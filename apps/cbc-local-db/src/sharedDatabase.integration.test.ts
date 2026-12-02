import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { PGlite, protocol } from '@electric-sql/pglite';
import { GateTimeoutError } from './gate.ts';
import { SharedDatabase, TransactionClosedError, type SocketDatabase } from './sharedDatabase.ts';

const SHORT = { busyMilliseconds: 100, idleTransactionMilliseconds: 100 };

async function openShared(timeouts = SHORT) {
  const pg = await PGlite.create();
  await pg.exec('CREATE TABLE birds (name TEXT)');
  return new SharedDatabase(pg, timeouts);
}

async function names(db: SharedDatabase): Promise<string[]> {
  const res = await db.query('SELECT name FROM birds ORDER BY name', []);
  return res.rows.map((row) => (row as { name: string }).name);
}

/** Sends one statement the way pglite-socket does for psql. */
function socketStatement(view: SocketDatabase, sql: string): Promise<void> {
  return view.runExclusive(() =>
    view.execProtocolRawStream(protocol.serialize.query(sql), { onRawData: () => undefined })
  );
}

/** Resolves to whether `promise` settled within `ms`. */
async function settlesWithin(promise: Promise<unknown>, ms: number): Promise<boolean> {
  const marker = Symbol('pending');
  return (await Promise.race([promise.then(() => true, () => true), sleep(ms, marker)])) !== marker;
}

test('a committed transaction keeps every change made across calls', async () => {
  const db = await openShared();
  const id = await db.begin();
  await db.queryIn(id, 'INSERT INTO birds VALUES ($1)', ['wren']);
  await db.execIn(id, "INSERT INTO birds VALUES ('owl')");
  await db.commit(id);

  assert.deepEqual(await names(db), ['owl', 'wren']);
});

test('a rolled-back transaction keeps none of its changes', async () => {
  const db = await openShared();
  const id = await db.begin();
  await db.queryIn(id, 'INSERT INTO birds VALUES ($1)', ['wren']);
  await db.rollback(id);

  assert.deepEqual(await names(db), []);
  await assert.rejects(db.queryIn(id, 'SELECT 1', []), TransactionClosedError);
});

test('a second app transaction waits until the first one ends', async () => {
  const db = await openShared({ busyMilliseconds: 5_000, idleTransactionMilliseconds: 5_000 });
  const first = await db.begin();
  await db.queryIn(first, 'INSERT INTO birds VALUES ($1)', ['wren']);
  const second = db.begin();

  assert.equal(await settlesWithin(second, 50), false);
  await db.commit(first);
  const secondId = await second;
  assert.deepEqual(
    (await db.queryIn(secondId, 'SELECT name FROM birds', [])).rows,
    [{ name: 'wren' }]
  );
  await db.commit(secondId);
});

test('a transaction left idle rolls back and its id stops working', async () => {
  const db = await openShared();
  const id = await db.begin();
  await db.queryIn(id, 'INSERT INTO birds VALUES ($1)', ['wren']);
  await sleep(250);

  await assert.rejects(db.commit(id), TransactionClosedError);
  assert.deepEqual(await names(db), []);
});

test('a psql statement waits while an app transaction is open', async () => {
  const db = await openShared({ busyMilliseconds: 5_000, idleTransactionMilliseconds: 5_000 });
  const view = db.socketView();
  const id = await db.begin();
  await db.queryIn(id, 'INSERT INTO birds VALUES ($1)', ['wren']);

  const fromPsql = socketStatement(view, "INSERT INTO birds VALUES ('owl')");
  assert.equal(await settlesWithin(fromPsql, 50), false);
  assert.equal(view.isInTransaction(), false);

  await db.rollback(id);
  await fromPsql;
  assert.deepEqual(await names(db), ['owl']);
});

test('a psql transaction holds app calls until it commits, and the app says another tool has it', async () => {
  const db = await openShared();
  const view = db.socketView();
  await socketStatement(view, 'BEGIN');
  await socketStatement(view, "INSERT INTO birds VALUES ('owl')");
  assert.equal(view.isInTransaction(), true);

  await assert.rejects(db.query('SELECT 1', []), GateTimeoutError);
  await assert.rejects(db.begin(), GateTimeoutError);

  await socketStatement(view, 'COMMIT');
  assert.equal(view.isInTransaction(), false);
  assert.deepEqual(await names(db), ['owl']);
});

test('a psql connection that drops mid-transaction is rolled back and frees the database', async () => {
  const db = await openShared();
  const view = db.socketView();
  await socketStatement(view, 'BEGIN');
  await socketStatement(view, "INSERT INTO birds VALUES ('owl')");

  // pglite-socket sends this when a connection closes inside a transaction.
  await view.exec('ROLLBACK');

  assert.deepEqual(await names(db), []);
});

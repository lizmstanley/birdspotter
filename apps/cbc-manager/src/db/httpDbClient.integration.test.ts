import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { startServer, type RunningServer } from '../../../cbc-local-db/src/server.ts';
import { LocalServerTokenError, LocalServerUnreachableError } from './errors.ts';
import { HttpDbClient } from './httpDbClient.ts';

const running: RunningServer[] = [];
after(() => Promise.all(running.map((server) => server.close())));

async function start(): Promise<RunningServer> {
  const server = await startServer({ httpPort: 0, pgPort: null });
  running.push(server);
  return server;
}

test('a row comes back with the same JS values PGlite gives in the browser', async () => {
  const server = await start();
  const client = new HttpDbClient(server.httpUrl, server.token);
  const sql = `SELECT DATE '2026-12-14' AS day, TIMESTAMPTZ '2026-12-14 07:30:00.123+00' AS at,
    2::BIGINT AS small, 9007199254740993::BIGINT AS big, 1.50::NUMERIC AS num,
    '{"a":[1,null]}'::JSONB AS doc, ARRAY['a','b'] AS list, NULL::TEXT AS none`;

  const [overHttp, inPglite] = await Promise.all([client.query(sql), PGlite.create().then((pg) => pg.query(sql))]);

  assert.deepEqual(overHttp.rows, inPglite.rows);
  assert.ok((overHttp.rows[0] as { at: unknown }).at instanceof Date);
  assert.equal(typeof (overHttp.rows[0] as { big: unknown }).big, 'bigint');
});

test('a throw inside a transaction rolls back every statement it ran', async () => {
  const server = await start();
  const client = new HttpDbClient(server.httpUrl, server.token);
  await client.exec('CREATE TABLE birds (name TEXT)');

  await assert.rejects(
    client.transaction(async (tx) => {
      await tx.query('INSERT INTO birds VALUES ($1)', ['wren']);
      throw new Error('stop');
    }),
    /stop/
  );

  assert.deepEqual((await client.query('SELECT name FROM birds')).rows, []);
});

test('a wrong token and a server that is not running each get their own error', async () => {
  const server = await start();
  await assert.rejects(new HttpDbClient(server.httpUrl, 'wrong').checkServer(), LocalServerTokenError);

  const stopped = await start();
  await stopped.close();
  running.splice(running.indexOf(stopped), 1);
  await assert.rejects(new HttpDbClient(stopped.httpUrl, stopped.token).checkServer(), LocalServerUnreachableError);
});

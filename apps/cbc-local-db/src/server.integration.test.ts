import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { promisify } from 'node:util';
import { DataDirInUseError } from './dataDirLock.ts';
import { startServer, type RunningServer } from './server.ts';

const APP_ORIGIN = 'https://lizstanley.com';
const running: RunningServer[] = [];

after(() => Promise.all(running.map((server) => server.close())));

async function start(options: Partial<Parameters<typeof startServer>[0]> = {}): Promise<RunningServer> {
  const server = await startServer({ httpPort: 0, pgPort: null, ...options });
  running.push(server);
  return server;
}

function call(server: RunningServer, path: string, body?: unknown, headers: Record<string, string> = {}) {
  return fetch(`${server.httpUrl}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { Authorization: `Bearer ${server.token}`, 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

test('health reports the API version to a caller with the token', async () => {
  const server = await start();
  const res = await call(server, '/health');
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { apiVersion: 1 });
});

test('a call without the right token is refused', async () => {
  const server = await start();
  const res = await call(server, '/query', { sql: 'SELECT 1' }, { Authorization: 'Bearer wrong' });
  assert.equal(res.status, 401);
  assert.equal((await res.json()).error.kind, 'token');
});

test('a page from another origin is refused, even with the token', async () => {
  const server = await start();
  const res = await call(server, '/health', undefined, { Origin: 'https://example.com' });
  assert.equal(res.status, 403);
  assert.equal(res.headers.get('access-control-allow-origin'), null);
});

test("the app's origin passes the preflight, including Chrome's local network check", async () => {
  const server = await start();
  const res = await fetch(`${server.httpUrl}/query`, {
    method: 'OPTIONS',
    headers: {
      Origin: APP_ORIGIN,
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'authorization, content-type',
      'Access-Control-Request-Private-Network': 'true',
    },
  });
  assert.equal(res.status, 204);
  assert.equal(res.headers.get('access-control-allow-origin'), APP_ORIGIN);
  assert.equal(res.headers.get('access-control-allow-private-network'), 'true');
});

test('a query returns dates tagged, and other types as PGlite gives them', async () => {
  const server = await start();
  const res = await call(server, '/query', {
    sql: `SELECT DATE '2026-12-14' AS day, 2::BIGINT AS big, 1.5::NUMERIC AS num, $1::JSONB AS doc, ARRAY['a','b'] AS list`,
    params: ['{"a":1}'],
  });
  assert.deepEqual((await res.json()).rows, [
    { day: { $date: new Date('2026-12-14T00:00:00Z').getTime() }, big: 2, num: '1.5', doc: { a: 1 }, list: ['a', 'b'] },
  ]);
});

test('an int8 past 2^53 comes back tagged, and the server keeps answering', async () => {
  const server = await start();
  const res = await call(server, '/query', { sql: 'SELECT 9007199254740993::BIGINT AS n' });
  assert.deepEqual((await res.json()).rows, [{ n: { $bigint: '9007199254740993' } }]);
  assert.equal((await call(server, '/health')).status, 200);
});

test('a database error comes back with its Postgres code', async () => {
  const server = await start();
  const res = await call(server, '/query', { sql: 'SELECT * FROM no_such_table' });
  assert.equal(res.status, 400);
  const { error } = await res.json();
  assert.equal(error.kind, 'database');
  assert.equal(error.code, '42P01');
});

test("an app call waits out the app's own transaction, however long", async () => {
  const server = await start({ timeouts: { busyMilliseconds: 50, idleTransactionMilliseconds: 5_000 } });
  const { transaction } = await (await call(server, '/begin', {})).json();

  const waiting = call(server, '/query', { sql: 'SELECT 1 AS one' });
  await sleep(200);
  await call(server, '/commit', { transaction });

  const res = await waiting;
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).rows, [{ one: 1 }]);
});

test('a call naming a transaction that ended is refused', async () => {
  const server = await start();
  const { transaction } = await (await call(server, '/begin', {})).json();
  await call(server, '/commit', { transaction });

  const res = await call(server, '/query', { sql: 'SELECT 1', transaction });
  assert.equal(res.status, 410);
  assert.equal((await res.json()).error.kind, 'transaction_closed');
});

test('the data folder keeps the data and the token across restarts, and only its owner reads the token', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'cbc-local-db-'));
  try {
    const first = await startServer({ dataDir, httpPort: 0, pgPort: null });
    await call(first, '/exec', { sql: "CREATE TABLE birds (name TEXT); INSERT INTO birds VALUES ('wren')" });
    await first.close();

    const second = await startServer({ dataDir, httpPort: 0, pgPort: null });
    const res = await call(second, '/query', { sql: 'SELECT name FROM birds' });
    await second.close();

    assert.equal(second.token, first.token);
    assert.equal((await readFile(join(dataDir, 'token'), 'utf8')).trim(), first.token);
    assert.equal((await stat(join(dataDir, 'token'))).mode & 0o777, 0o600);
    assert.deepEqual((await res.json()).rows, [{ name: 'wren' }]);
  } finally {
    await rm(dataDir, { recursive: true, force: true });
  }
});

test('a second server on a data folder in use refuses to start, and the folder frees on close', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'cbc-local-db-'));
  try {
    const first = await startServer({ dataDir, httpPort: 0, pgPort: null });
    await assert.rejects(startServer({ dataDir, httpPort: 0, pgPort: null }), DataDirInUseError);
    await first.close();

    const second = await startServer({ dataDir, httpPort: 0, pgPort: null });
    await second.close();
  } finally {
    await rm(dataDir, { recursive: true, force: true });
  }
});

test('a lock left by a process that has exited is taken over', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'cbc-local-db-'));
  try {
    const { stdout } = await promisify(execFile)(process.execPath, ['-p', 'process.pid']);
    await writeFile(join(dataDir, 'server.pid'), stdout.trim());

    const server = await startServer({ dataDir, httpPort: 0, pgPort: null });
    await server.close();
  } finally {
    await rm(dataDir, { recursive: true, force: true });
  }
});

test('a lock file that names no process yet counts as held', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'cbc-local-db-'));
  try {
    await writeFile(join(dataDir, 'server.pid'), '');
    await assert.rejects(
      startServer({ dataDir, httpPort: 0, pgPort: null }),
      (err) => err instanceof DataDirInUseError && err.pid === null
    );
  } finally {
    await rm(dataDir, { recursive: true, force: true });
  }
});

const hasPsql = await promisify(execFile)('psql', ['--version']).then(
  () => true,
  () => false
);

test('psql reads what the app wrote through the socket', { skip: !hasPsql && 'psql is not installed' }, async () => {
  const server = await start({ pgPort: 0 });
  await call(server, '/exec', { sql: "CREATE TABLE birds (name TEXT); INSERT INTO birds VALUES ('wren')" });

  const { stdout } = await promisify(execFile)('psql', [server.pgUrl ?? '', '-tAc', 'SELECT name FROM birds']);
  assert.equal(stdout.trim(), 'wren');
});

test('an app call that waits on a psql transaction past the busy timeout gets a busy reply', { skip: !hasPsql && 'psql is not installed' }, async () => {
  const server = await start({ pgPort: 0, timeouts: { busyMilliseconds: 100, idleTransactionMilliseconds: 5_000 } });
  const psql = spawn('psql', ['-q', server.pgUrl ?? ''], { stdio: ['pipe', 'pipe', 'inherit'] });
  const psqlDone = new Promise((resolve) => psql.once('exit', resolve));
  const output = once(psql.stdout, 'data');
  psql.stdin.write("BEGIN; SELECT 'open';\n");
  await output;

  const res = await call(server, '/query', { sql: 'SELECT 1' });
  psql.stdin.end('COMMIT;\n');
  await psqlDone;

  assert.equal(res.status, 503);
  assert.equal((await res.json()).error.kind, 'busy');
  assert.equal((await call(server, '/query', { sql: 'SELECT 1' })).status, 200);
});

// Starts a compiled local database server twice on one new data folder, as a user would, and
// checks what the app relies on: the printed address and token, /health, citext, and data kept
// across a restart. Runs psql against the printed connection string when psql is on PATH.
// Usage: node scripts/smoke-local-db-binary.ts <path to binary>
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { chmod, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { once } from 'node:events';

const STARTUP_TIMEOUT_MS = 60_000;
const HTTP_PORT = '15480';
const PG_PORT = '15481';

interface Started {
  readonly child: ChildProcess;
  readonly address: string;
  readonly token: string;
  readonly pgUrl: string;
}

class SmokeTestError extends Error {
  constructor(message: string) {
    super(`smoke-local-db-binary: ${message}`);
    this.name = 'SmokeTestError';
  }
}

function printedValue(output: string, pattern: RegExp): string | null {
  return pattern.exec(output)?.[1] ?? null;
}

async function start(binary: string, dataDir: string): Promise<Started> {
  const child = spawn(binary, ['--data-dir', dataDir, '--port', HTTP_PORT, '--pg-port', PG_PORT], {
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  let output = '';
  const ready = new Promise<Started>((resolveStart, rejectStart) => {
    child.once('exit', (code) => rejectStart(new SmokeTestError(`the server exited with ${code} before it was ready.\n${output}`)));
    child.stdout?.on('data', (chunk: Buffer) => {
      output += chunk.toString('utf8');
      const address = printedValue(output, /Address: (\S+)/);
      const token = printedValue(output, /Token: +(\S+)/);
      const pgUrl = printedValue(output, /psql (postgresql:\/\/\S+)/);
      if (address && token && pgUrl) resolveStart({ child, address, token, pgUrl });
    });
  });
  const timeout = new Promise<never>((_, rejectTimeout) => {
    setTimeout(() => rejectTimeout(new SmokeTestError(`no address after ${STARTUP_TIMEOUT_MS} ms.\n${output}`)), STARTUP_TIMEOUT_MS).unref();
  });
  try {
    return await Promise.race([ready, timeout]);
  } catch (err) {
    child.kill();
    throw err;
  }
}

async function stop(child: ChildProcess): Promise<void> {
  // Already gone: the failed call that led here carries the error.
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, 'exit');
  child.kill('SIGINT');
  const [code] = (await exited) as [number | null];
  // Windows has no SIGINT: Node ends the process outright, so there the restart checks only that data survives.
  if (process.platform !== 'win32' && code !== 0) {
    throw new SmokeTestError(`the server exited with ${code} on Ctrl+C, not 0.`);
  }
}

async function call(server: Started, path: string, body?: object): Promise<Record<string, unknown>> {
  const response = await fetch(`${server.address}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${server.token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const reply = (await response.json()) as Record<string, unknown>;
  if (!response.ok) throw new SmokeTestError(`${path} answered ${response.status}: ${JSON.stringify(reply)}`);
  return reply;
}

async function rows(server: Started, sql: string): Promise<Record<string, unknown>[]> {
  return (await call(server, '/query', { sql })).rows as Record<string, unknown>[];
}

function expectEqual(actual: unknown, expected: unknown, what: string): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new SmokeTestError(`${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}.`);
  }
}

function hasPsql(): boolean {
  try {
    execFileSync('psql', ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

async function firstStart(binary: string, dataDir: string): Promise<string> {
  const server = await start(binary, dataDir);
  try {
    const health = await call(server, '/health');
    if (typeof health.apiVersion !== 'number') throw new SmokeTestError(`/health gave ${JSON.stringify(health)}.`);
    await call(server, '/exec', {
      sql: "CREATE EXTENSION citext; CREATE TABLE smoke (name citext); INSERT INTO smoke VALUES ('Snowy Owl');",
    });
    expectEqual(await rows(server, "SELECT count(*)::int AS n FROM smoke WHERE name = 'SNOWY OWL'"), [{ n: 1 }], 'citext match');
    if (hasPsql()) {
      const out = execFileSync('psql', [server.pgUrl, '-tAc', 'SELECT name FROM smoke'], { encoding: 'utf8' });
      expectEqual(out.trim(), 'Snowy Owl', 'psql read');
    } else {
      console.log('psql is not on PATH; skipped the psql check.');
    }
    return server.token;
  } finally {
    await stop(server.child);
  }
}

async function restart(binary: string, dataDir: string, firstToken: string): Promise<void> {
  const server = await start(binary, dataDir);
  try {
    expectEqual(server.token, firstToken, 'token after restart');
    expectEqual(await rows(server, 'SELECT name FROM smoke'), [{ name: 'Snowy Owl' }], 'rows after restart');
  } finally {
    await stop(server.child);
  }
}

const binaryArg = process.argv[2];
if (!binaryArg) {
  console.error('Usage: node scripts/smoke-local-db-binary.ts <path to binary>');
  process.exit(1);
}
const binary = resolve(binaryArg);
// A download, or an artifact from another job, arrives without the execute bit.
if (process.platform !== 'win32') await chmod(binary, 0o755);

const dataDir = await mkdtemp(join(tmpdir(), 'cbc-local-db-smoke-'));
try {
  const token = await firstStart(binary, dataDir);
  await restart(binary, dataDir, token);
  console.log(`${binaryArg}: started, answered /health, matched with citext, and kept its data across a restart.`);
} finally {
  await rm(dataDir, { recursive: true, force: true });
}

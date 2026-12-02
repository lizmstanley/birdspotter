import { homedir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import type { PgliteFiles } from './openPglite.ts';
import { startServer } from './server.ts';

const USAGE = `Usage: cbc-local-db [--data-dir <folder>] [--port <port>] [--pg-port <port>]

  --data-dir  Folder for your data (env CBC_DB_DIR). Default: ${join('~', 'cbc-local-db')}
  --port      Port the app calls (env CBC_DB_PORT). Default: 5480
  --pg-port   Port for psql and other Postgres tools (env CBC_DB_PG_PORT). Default: 5481`;

function port(text: string, name: string): number {
  const value = Number(text);
  if (!Number.isInteger(value) || value < 1 || value > 65535) {
    throw new Error(`${name} must be a whole number from 1 to 65535.`);
  }
  return value;
}

async function main(pgliteFiles: PgliteFiles | undefined): Promise<void> {
  const { values } = parseArgs({
    options: {
      'data-dir': { type: 'string' },
      port: { type: 'string' },
      'pg-port': { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help) {
    console.log(USAGE);
    return;
  }

  const dataDir = values['data-dir'] ?? process.env.CBC_DB_DIR ?? join(homedir(), 'cbc-local-db');
  const server = await startServer({
    dataDir,
    httpPort: port(values.port ?? process.env.CBC_DB_PORT ?? '5480', '--port'),
    pgPort: port(values['pg-port'] ?? process.env.CBC_DB_PG_PORT ?? '5481', '--pg-port'),
    pgliteFiles,
  });

  console.log(`CBC local database is running.

Data folder: ${dataDir}

In CBC Circle Manager, open Help, find "Where your data lives", choose
"Local database server", and enter:
  Address: ${server.httpUrl}
  Token:   ${server.token}

Connect from psql or another Postgres tool:
  psql ${server.pgUrl}

Leave this window open while you use the app. Press Ctrl+C to stop.`);

  const stop = () => {
    server.close().then(
      () => process.exit(0),
      (err: unknown) => {
        console.error(err);
        process.exit(1);
      }
    );
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

/**
 * Reads the flags, starts the server, and stops it on Ctrl+C. Exits the process on failure.
 * @param pgliteFiles PGlite's own files, for a build that carries them inside
 */
export function runServerCommand(pgliteFiles?: PgliteFiles): void {
  main(pgliteFiles).catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}

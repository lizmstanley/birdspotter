import { mkdir } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import type { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { lockDataDir } from './dataDirLock.ts';
import { APP_ORIGINS, createApiHandler } from './httpApi.ts';
import { openPglite, type PgliteFiles } from './openPglite.ts';
import { SharedDatabase, type SharedDatabaseTimeouts } from './sharedDatabase.ts';
import { loadOrCreateToken, newToken } from './token.ts';

const HOST = '127.0.0.1';
// GUI tools such as DBeaver and pgAdmin open more than one connection.
const MAX_SOCKET_CONNECTIONS = 8;

export const DEFAULT_TIMEOUTS: SharedDatabaseTimeouts = {
  busyMilliseconds: 10_000,
  idleTransactionMilliseconds: 30_000,
};

export interface ServerOptions {
  /** Folder for the database and the token; omit for a database in memory with a new token. */
  readonly dataDir?: string;
  /** 0 picks a free port. */
  readonly httpPort: number;
  /** 0 picks a free port; null starts no socket for psql. */
  readonly pgPort: number | null;
  readonly allowedOrigins?: readonly string[];
  readonly timeouts?: SharedDatabaseTimeouts;
  /** PGlite's own files, for a build that carries them inside; omit to load them from node_modules. */
  readonly pgliteFiles?: PgliteFiles;
  /** A data folder saved by PGlite's `dumpDataDir`, for an in-memory server to start from. Ignored with `dataDir`. */
  readonly initialData?: Blob;
}

export interface RunningServer {
  /** The address to enter in the app. */
  readonly httpUrl: string;
  /** The psql connection string, or null when no socket was started. */
  readonly pgUrl: string | null;
  readonly token: string;
  close(): Promise<void>;
}

interface OpenDatabase {
  readonly db: PGlite;
  readonly token: string;
  /** Closes the database and gives up the data folder. */
  readonly close: () => Promise<void>;
}

async function openDatabase(
  dataDir: string | undefined,
  pgliteFiles: PgliteFiles | undefined,
  initialData: Blob | undefined
): Promise<OpenDatabase> {
  if (dataDir === undefined) {
    const db = await openPglite(undefined, pgliteFiles, initialData);
    return { db, token: newToken(), close: () => db.close() };
  }
  await mkdir(dataDir, { recursive: true, mode: 0o700 });
  const unlock = await lockDataDir(dataDir);
  try {
    const token = await loadOrCreateToken(dataDir);
    // Postgres wants its data folder to itself, so the token and lock sit beside it.
    const db = await openPglite(join(dataDir, 'pgdata'), pgliteFiles);
    return {
      db,
      token,
      close: async () => {
        await db.close();
        await unlock();
      },
    };
  } catch (err) {
    await unlock();
    throw err;
  }
}

function listen(server: Server, port: number): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, HOST, () => {
      server.off('error', reject);
      resolve((server.address() as AddressInfo).port);
    });
  });
}

/** Opens the database and starts the HTTP API for the app and, unless `pgPort` is null, the socket for psql. */
export async function startServer(options: ServerOptions): Promise<RunningServer> {
  const { db, token, close: closeDatabase } = await openDatabase(options.dataDir, options.pgliteFiles, options.initialData);
  const shared = new SharedDatabase(db, options.timeouts ?? DEFAULT_TIMEOUTS);
  const handler = createApiHandler({ db: shared, token, allowedOrigins: options.allowedOrigins ?? APP_ORIGINS });
  const http = createServer((req, res) => {
    // A failure after the reply started can't become an error reply; end that request, keep the server.
    handler(req, res).catch((err: unknown) => {
      console.error(`Could not answer ${req.method} ${req.url}: ${String(err)}`);
      res.destroy();
    });
  });
  let socket: PGLiteSocketServer | null = null;

  try {
    const httpPort = await listen(http, options.httpPort);
    let pgUrl: string | null = null;
    if (options.pgPort !== null) {
      socket = new PGLiteSocketServer({
        // pglite-socket calls only the SocketDatabase members, and the view routes them through the gate.
        db: shared.socketView() as PGlite,
        host: HOST,
        port: options.pgPort,
        maxConnections: MAX_SOCKET_CONNECTIONS,
      });
      await socket.start();
      pgUrl = `postgresql://postgres@${socket.getServerConn()}/postgres`;
    }

    const runningSocket = socket;
    return {
      httpUrl: `http://${HOST}:${httpPort}`,
      pgUrl,
      token,
      async close() {
        await runningSocket?.stop();
        http.closeAllConnections();
        await new Promise<void>((resolve) => http.close(() => resolve()));
        await shared.rollbackAll();
        await closeDatabase();
      },
    };
  } catch (err) {
    await socket?.stop();
    http.close();
    await closeDatabase();
    throw err;
  }
}

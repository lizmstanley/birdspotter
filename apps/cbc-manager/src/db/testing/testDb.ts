import { readdirSync, readFileSync } from 'node:fs';
import { afterEach } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { citext } from '@electric-sql/pglite/contrib/citext';
import { startServer, type RunningServer } from '../../../../cbc-local-db/src/server.ts';
import { CbcDb } from '../cbcDb.ts';
import { HttpDbClient } from '../httpDbClient.ts';
import { parseMigrationFiles, type Migration } from '../migrations.ts';
import type { DbClient, Queryable } from '../queryable.ts';

const MIGRATIONS_DIR = new URL('../../../db/migrations/', import.meta.url);

export const migrations: Migration[] = parseMigrationFiles(
  Object.fromEntries(
    readdirSync(MIGRATIONS_DIR).map((file) => [
      file,
      readFileSync(new URL(file, MIGRATIONS_DIR), 'utf8'),
    ])
  )
);

export const viewsSql = readFileSync(new URL('../../../db/views.sql', import.meta.url), 'utf8');

/** `npm run test:local-db` sets this, so the same suites run against the local database server. */
const overLocalServer = process.env.CBC_TEST_DB === 'local-server';
const servers: RunningServer[] = [];
const loaded: PGlite[] = [];

// Each server holds a whole database in memory, so one left open per test until the file ends can exhaust the CI runner.
afterEach(() =>
  Promise.all([...servers.splice(0).map((server) => server.close()), ...loaded.splice(0).map((db) => db.close())])
);

/** An empty database: in-memory PGlite, or a local database server holding one. */
export async function openMemoryClient(): Promise<DbClient> {
  if (!overLocalServer) return PGlite.create({ extensions: { citext } });
  const server = await startServer({ httpPort: 0, pgPort: null });
  servers.push(server);
  return new HttpDbClient(server.httpUrl, server.token);
}

let snapshot: Promise<Blob> | null = null;

/** The migrated database, saved once per test process: migrating takes seconds, loading a copy milliseconds. */
function migratedSnapshot(): Promise<Blob> {
  snapshot ??= (async () => {
    const source = await PGlite.create({ extensions: { citext } });
    try {
      await dbOver(source).init();
      return await source.dumpDataDir('none');
    } finally {
      await source.close();
    }
  })();
  return snapshot;
}

/** A database of its own at the latest version, with views, started from the saved copy. */
async function openMigratedClient(): Promise<DbClient> {
  const data = await migratedSnapshot();
  if (!overLocalServer) {
    const db = await PGlite.create({ extensions: { citext }, loadDataDir: data });
    loaded.push(db);
    return db;
  }
  const server = await startServer({ httpPort: 0, pgPort: null, initialData: data });
  servers.push(server);
  return new HttpDbClient(server.httpUrl, server.token);
}

export function dbOver(client: DbClient, overrideMigrations: readonly Migration[] = migrations): CbcDb {
  return new CbcDb(() => Promise.resolve(client), overrideMigrations, viewsSql);
}

/** Brings `client` to the version just before `migrationName`, without views: today's views read tables later migrations add. */
export async function initBefore(client: DbClient, migrationName: string): Promise<void> {
  const index = migrations.findIndex((m) => m.name === migrationName);
  if (index < 0) throw new Error(`testDb: no migration named ${migrationName}`);
  await new CbcDb(() => Promise.resolve(client), migrations.slice(0, index), '').init();
}

export async function openTestDb(): Promise<{ db: CbcDb; client: DbClient }> {
  const client = await openMigratedClient();
  const db = dbOver(client);
  await db.init();
  return { db, client };
}

export async function scalar<T>(client: Queryable, sql: string, params: unknown[] = []): Promise<T> {
  const res = await client.query<Record<string, T>>(sql, params);
  return Object.values(res.rows[0])[0];
}

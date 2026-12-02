import type { DataStore } from '../services/dataStore.ts';
import { browserMigrations, browserViewsSql } from './browserMigrations.ts';
import { CbcDb } from './cbcDb.ts';
import { HttpDbClient } from './httpDbClient.ts';
import { LocalCbcDb } from './pgliteDb.ts';

/**
 * The one place the app picks its database client. With the server chosen and not running,
 * init() fails with LocalServerUnreachableError; it never falls back to the browser copy.
 */
export function openCbcDb(store: DataStore): CbcDb {
  if (store.kind === 'browser') return new LocalCbcDb();
  const client = new HttpDbClient(store.address, store.token);
  return new CbcDb(
    async () => {
      await client.checkServer();
      return client;
    },
    browserMigrations,
    browserViewsSql
  );
}

import { PGlite } from '@electric-sql/pglite';
import { citext } from '@electric-sql/pglite/contrib/citext';
import { CbcDb } from './cbcDb.ts';
import { browserMigrations, browserViewsSql } from './browserMigrations.ts';

export type * from './types.ts';
export * from './errors.ts';

// Postgres can't open a data folder from another major version, so the name carries it.
const BROWSER_DATA_DIR = 'idb://cbc-circle-manager-pg19';

export class LocalCbcDb extends CbcDb {
  constructor() {
    super(
      () => PGlite.create(BROWSER_DATA_DIR, { extensions: { citext } }),
      browserMigrations,
      browserViewsSql
    );
  }
}

# Circle manager

Rules for `apps/cbc-manager/` only. The root `AGENTS.md` applies too.

## Database

- The UI calls only `CbcDb` (`src/db/cbcDb.ts`). Only `pgliteDb.ts` opens PGlite on IndexedDB.
- Migrations: add a new numbered file in `db/migrations/`. Never edit a shipped one. `parseMigrationFiles` throws on a numbering gap.
- `db/views.sql` runs on every start. Every statement must be safe to rerun.
- Rows are scoped by `circle_code` with composite foreign keys.

## SheetJS

- `xlsx` is a `cdn.sheetjs.com` tarball URL, because SheetJS no longer publishes to npm and the npm copy has open advisories. npm audit and Dependabot do not track it.
- Update with `npm install --save <url> -w apps/cbc-manager` after checking the SheetJS changelog.

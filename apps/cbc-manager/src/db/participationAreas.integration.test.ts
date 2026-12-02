import { test } from 'node:test';
import assert from 'node:assert/strict';
import { StaleAreaAssignmentError } from './errors.ts';
import { openTestDb } from './testing/testDb.ts';
import type { CbcDb } from './cbcDb.ts';
import type { ImportedParticipantRow, ImportOptions } from './types.ts';

const CIRCLE = 'INBL';
const UPDATE: ImportOptions = { updateExisting: true, isCurrentList: false, defaultRsvp: 'confirmed' };

async function dbWithAda() {
  const ctx = await openTestDb();
  await ctx.db.upsertFavoriteCircle({ code: CIRCLE, name: 'Bloomington', center_lat: 39.1, center_lng: -86.5, setActive: true });
  await load(ctx.db, [{ full_name: 'Ada', email: 'ada@example.com', counter_type: 'field', area_code: '1A' }]);
  await load(ctx.db, [{ full_name: 'Grace', email: 'grace@example.com', counter_type: 'field', area_code: '3C' }]);
  await ctx.client.query(`INSERT INTO public.areas (circle_code, code, sort_order) VALUES ($1, '2B', 20)`, [CIRCLE]);
  const ada = (await ctx.db.getAssignments(CIRCLE)).find((row) => row.full_name === 'Ada');
  assert.ok(ada);
  return { ...ctx, adaId: ada.participation_id };
}

const load = (db: CbcDb, rows: ImportedParticipantRow[], options: ImportOptions = UPDATE) =>
  db.importParticipants(CIRCLE, rows, options);

const adaRows = (db: CbcDb) =>
  db
    .getAssignments(CIRCLE)
    .then((rows) => rows.filter((row) => row.full_name === 'Ada').map((row) => [row.area, row.is_area_leader]));

test('a person with two areas has a row under each and counts toward both areas', async () => {
  const { db, adaId } = await dbWithAda();
  await load(db, [{ full_name: 'Ada', email: 'ada@example.com', area_code: '2B' }]);
  await db.setAreaLeader(adaId, '2B', true);

  assert.deepEqual(await adaRows(db), [['1A', false], ['2B', true]]);
  const open = (await db.getOpenAreas(CIRCLE)).map((row) => row.area);
  assert.equal(open.includes('1A') || open.includes('2B'), false);
});

test('reassigning one area replaces only that area', async () => {
  const { db, adaId } = await dbWithAda();
  await db.addArea(adaId, '2B');

  await db.reassignArea(adaId, '1A', '3C');

  assert.deepEqual(await adaRows(db), [['2B', false], ['3C', false]]);
});

test('a second change from an area the person no longer has is refused and adds nothing', async () => {
  const { db, adaId } = await dbWithAda();
  await db.reassignArea(adaId, '1A', '2B');

  await assert.rejects(
    db.reassignArea(adaId, '1A', '3C'),
    (err) => err instanceof StaleAreaAssignmentError && err.participationId === adaId && err.areaCode === '1A'
  );

  assert.deepEqual(await adaRows(db), [['2B', false]]);
});

test('unassigning each area leaves the person on the list with no area', async () => {
  const { db, adaId } = await dbWithAda();
  await db.addArea(adaId, '2B');

  await db.reassignArea(adaId, '1A', null);
  assert.deepEqual(await adaRows(db), [['2B', false]]);
  await db.reassignArea(adaId, '2B', null);

  assert.deepEqual(await adaRows(db), [[null, false]]);
});

test('an area the person led in an earlier season starts marked led, and the mark can be cleared', async () => {
  const { db, adaId } = await dbWithAda();
  await db.setAreaLeader(adaId, '1A', true);
  const season = (await db.getSavedCircles())[0].current_year as number;
  await db.rolloverSeason(CIRCLE, season + 1, { carryAssignments: false });
  await load(db, [{ full_name: 'Ada', email: 'ada@example.com', area_code: '3C' }]);
  const [newSeason] = (await db.getAssignments(CIRCLE)).filter((row) => row.full_name === 'Ada');

  await db.addArea(newSeason.participation_id, '1A');
  assert.deepEqual(await adaRows(db), [['1A', true], ['3C', false]]);
  await db.setAreaLeader(newSeason.participation_id, '1A', false);

  assert.deepEqual(await adaRows(db), [['1A', false], ['3C', false]]);
});

test('importing a file adds its area to the season and never removes one', async () => {
  const { db } = await dbWithAda();

  await load(db, [{ full_name: 'Ada', email: 'ada@example.com', area_code: '2B' }]);
  await load(db, [{ full_name: 'Ada', email: 'ada@example.com' }]);

  assert.deepEqual(await adaRows(db), [['1A', false], ['2B', false]]);
});

test('an import that only adds new people leaves an existing person areas alone', async () => {
  const { db } = await dbWithAda();

  await load(db, [{ full_name: 'Ada', email: 'ada@example.com', area_code: '2B' }], { ...UPDATE, updateExisting: false });

  assert.deepEqual(await adaRows(db), [['1A', false]]);
});

test('person history lists each area of a season in area order with its leader mark', async () => {
  const { db, adaId } = await dbWithAda();
  await db.addArea(adaId, '2B');
  await db.setAreaLeader(adaId, '2B', true);
  const ada = (await db.getAssignments(CIRCLE)).find((row) => row.participation_id === adaId);

  const history = await db.getPersonHistory(ada?.person_id ?? 0);

  assert.deepEqual(history?.seasons[0].areas, [
    { area_code: '1A', is_area_leader: false },
    { area_code: '2B', is_area_leader: true },
  ]);
});

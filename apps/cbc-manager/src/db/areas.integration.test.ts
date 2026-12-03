import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openTestDb } from './testing/testDb.ts';

const CIRCLE = 'INBL';

async function circleDb() {
  const ctx = await openTestDb();
  await ctx.db.upsertFavoriteCircle({ code: CIRCLE, name: 'Bloomington', center_lat: 39.1, center_lng: -86.5, setActive: true });
  return ctx;
}

async function noteOf(db: Awaited<ReturnType<typeof circleDb>>['db'], code: string) {
  return (await db.getAreas(CIRCLE)).find((a) => a.code === code)?.counter_note;
}

test('saving a note for an area with no row adds the area with the note, trimmed', async () => {
  const { db } = await circleDb();
  await db.setAreaCounterNote(CIRCLE, '3C', '  Meet at the library.\nPark in back.\n ');
  assert.equal(await noteOf(db, '3C'), 'Meet at the library.\nPark in back.');
});

test('saving a blank note clears it', async () => {
  const { db } = await circleDb();
  await db.setAreaCounterNote(CIRCLE, '3C', 'Meet at the library.');
  await db.setAreaCounterNote(CIRCLE, '3C', ' \n ');
  assert.equal(await noteOf(db, '3C'), null);
});

test('an imported point is saved on the map without becoming an area', async () => {
  const { db } = await circleDb();
  const square = { type: 'Polygon', coordinates: [[[-86.6, 39.0], [-86.5, 39.0], [-86.5, 39.1], [-86.6, 39.0]]] };
  const feeder = { type: 'Point', coordinates: [-86.55, 39.05] };

  const res = await db.upsertCircleBoundaries(CIRCLE, [
    { code: '4', name: 'Area 4', geometry: square },
    { code: 'point:Oak Feeder', name: 'Oak Feeder', geometry: feeder },
  ]);

  assert.equal(res.saved, 2);
  assert.deepEqual((await db.getAreas(CIRCLE)).map((a) => a.code), ['4']);
  assert.deepEqual(
    (await db.getCircleBoundaries(CIRCLE)).map((b) => [b.code, b.label, b.boundary_geojson]),
    [
      ['4', 'Area 4', square],
      ['point:Oak Feeder', 'Oak Feeder', feeder],
    ]
  );
});

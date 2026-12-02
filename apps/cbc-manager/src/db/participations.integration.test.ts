import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  AvailabilityTimeNotValidError,
  AvailabilityWindowOrderError,
  CompanionNotInSeasonError,
  ImportedTimeWindowError,
  ParticipationNotFoundError,
} from './errors.ts';
import { openTestDb, scalar } from './testing/testDb.ts';
import type { CbcDb } from './cbcDb.ts';
import type { AssignmentRow, ImportedParticipantRow, SeasonDetailsInput } from './types.ts';

const CIRCLE = 'INBL';
const OTHER_CIRCLE = 'ININ';

const NO_DETAILS: SeasonDetailsInput = {
  availability: null,
  available_from: null,
  available_to: null,
  travel_preference: null,
  companion_participation_ids: [],
};

const load = (db: CbcDb, rows: ImportedParticipantRow[], circleCode = CIRCLE) =>
  db.importParticipants(circleCode, rows, { updateExisting: true, isCurrentList: false, defaultRsvp: 'confirmed' });

async function dbWithCounters() {
  const ctx = await openTestDb();
  await ctx.db.upsertFavoriteCircle({ code: CIRCLE, name: 'Bloomington', center_lat: 39.1, center_lng: -86.5, setActive: true });
  await load(ctx.db, [
    { full_name: 'Ada', email: 'ada@example.com', area_code: '1A' },
    { full_name: 'Grace', email: 'grace@example.com', area_code: '2B' },
    { full_name: 'Linus', email: 'linus@example.com' },
  ]);
  const rows = await ctx.db.getAssignments(CIRCLE);
  const idOf = (name: string) => {
    const row = rows.find((r) => r.full_name === name);
    assert.ok(row);
    return row.participation_id;
  };
  return { ...ctx, ada: idOf('Ada'), grace: idOf('Grace'), linus: idOf('Linus') };
}

async function rowOf(db: CbcDb, name: string): Promise<AssignmentRow> {
  const row = (await db.getAssignments(CIRCLE)).find((r) => r.full_name === name);
  assert.ok(row);
  return row;
}

const companionNames = (row: AssignmentRow) => row.linked_companions.map((c) => c.full_name);

test('a partial day with its window and a season travel choice show on the assignment row', async () => {
  const { db, ada } = await dbWithCounters();

  await db.updateSeasonDetails(ada, {
    ...NO_DETAILS,
    availability: 'partial',
    available_from: '05:30',
    available_to: '12:00',
    travel_preference: 'walk',
  });

  const row = await rowOf(db, 'Ada');
  assert.deepEqual(
    [row.availability, row.available_from, row.available_to, row.travel_preference],
    ['partial', '05:30', '12:00', 'walk']
  );
});

test('the season travel choice overrides the usual one, and the usual one shows when the season has none', async () => {
  const { db, ada } = await dbWithCounters();
  const person = await rowOf(db, 'Ada');
  await db.updatePerson(person.person_id, { full_name: 'Ada', phone: null, ebird_username: null, travel_preference: 'drive' });
  assert.equal((await rowOf(db, 'Ada')).travel_preference, 'drive');

  await db.updateSeasonDetails(ada, { ...NO_DETAILS, travel_preference: 'walk' });

  assert.equal((await rowOf(db, 'Ada')).travel_preference, 'walk');
});

test('a full day drops any window sent with it', async () => {
  const { db, ada } = await dbWithCounters();

  await db.updateSeasonDetails(ada, { ...NO_DETAILS, availability: 'full_day', available_from: '08:00', available_to: '10:00' });

  const row = await rowOf(db, 'Ada');
  assert.deepEqual([row.availability, row.available_from, row.available_to], ['full_day', null, null]);
});

test('a window that ends before it starts, or a time that is not HH:MM, is refused', async () => {
  const { db, ada } = await dbWithCounters();
  const partial = { ...NO_DETAILS, availability: 'partial' as const };

  await assert.rejects(
    db.updateSeasonDetails(ada, { ...partial, available_from: '12:00', available_to: '08:00' }),
    (err) => err instanceof AvailabilityWindowOrderError && err.participationId === ada
  );
  await assert.rejects(
    db.updateSeasonDetails(ada, { ...partial, available_from: '8am', available_to: null }),
    (err) => err instanceof AvailabilityTimeNotValidError && err.time === '8am'
  );
  assert.equal((await rowOf(db, 'Ada')).availability, null);
});

test('a companion link shows on both people, and saving again replaces the links', async () => {
  const { db, ada, grace, linus } = await dbWithCounters();

  await db.updateSeasonDetails(grace, { ...NO_DETAILS, companion_participation_ids: [ada, linus] });
  assert.deepEqual(companionNames(await rowOf(db, 'Grace')), ['Ada', 'Linus']);
  assert.deepEqual(companionNames(await rowOf(db, 'Ada')), ['Grace']);

  await db.updateSeasonDetails(ada, { ...NO_DETAILS, companion_participation_ids: [linus] });

  assert.deepEqual(companionNames(await rowOf(db, 'Ada')), ['Linus']);
  assert.deepEqual(companionNames(await rowOf(db, 'Grace')), ['Linus']);
  assert.deepEqual(companionNames(await rowOf(db, 'Linus')), ['Ada', 'Grace']);
});

test('a companion from another circle, or the person themself, is refused and the old links stay', async () => {
  const { db, ada, grace } = await dbWithCounters();
  await db.updateSeasonDetails(ada, { ...NO_DETAILS, companion_participation_ids: [grace] });
  await db.upsertFavoriteCircle({ code: OTHER_CIRCLE, name: 'Indianapolis', center_lat: 39.8, center_lng: -86.2 });
  await load(db, [{ full_name: 'Margaret', email: 'margaret@example.com' }], OTHER_CIRCLE);
  const margaret = (await db.getAssignments(OTHER_CIRCLE))[0].participation_id;

  for (const companion of [margaret, ada]) {
    await assert.rejects(
      db.updateSeasonDetails(ada, { ...NO_DETAILS, travel_preference: 'walk', companion_participation_ids: [companion] }),
      (err) => err instanceof CompanionNotInSeasonError && err.companionParticipationId === companion
    );
  }

  const row = await rowOf(db, 'Ada');
  assert.deepEqual([companionNames(row), row.travel_preference], [['Grace'], null]);
});

test('a missing season record is refused', async () => {
  const { db } = await dbWithCounters();

  await assert.rejects(
    db.updateSeasonDetails(999_999, NO_DETAILS),
    (err) => err instanceof ParticipationNotFoundError && err.participationId === 999_999
  );
});

test('the companion choices are the other people in the same season, by name', async () => {
  const { db, grace } = await dbWithCounters();

  const choices = await db.getCompanionChoices(grace);

  assert.deepEqual(
    choices.map((c) => c.full_name),
    ['Ada', 'Linus']
  );
});

test("the person's history shows each season's details, with the season's own travel choice only", async () => {
  const { db, ada, grace } = await dbWithCounters();
  const person = await rowOf(db, 'Ada');
  await db.updatePerson(person.person_id, { full_name: 'Ada', phone: null, ebird_username: null, travel_preference: 'drive' });
  await db.updateSeasonDetails(ada, {
    ...NO_DETAILS,
    availability: 'partial',
    available_from: null,
    available_to: '11:00',
    companion_participation_ids: [grace],
  });

  const season = (await db.getPersonHistory(person.person_id))?.seasons[0];

  assert.ok(season);
  assert.deepEqual(
    {
      participation_id: season.participation_id,
      availability: season.availability,
      available_from: season.available_from,
      available_to: season.available_to,
      travel_preference: season.travel_preference,
      companions: season.linked_companions.map((c) => c.full_name),
    },
    {
      participation_id: ada,
      availability: 'partial',
      available_from: null,
      available_to: '11:00',
      travel_preference: null,
      companions: ['Grace'],
    }
  );
});

test('a rollover with carried assignments starts the new season with no availability, travel choice, or companions', async () => {
  const { db, client, ada, grace } = await dbWithCounters();
  await db.updateSeasonDetails(ada, {
    availability: 'partial',
    available_from: '06:00',
    available_to: '09:00',
    travel_preference: 'walk',
    companion_participation_ids: [grace],
  });
  const season = (await db.getSavedCircles())[0].current_year as number;

  await db.rolloverSeason(CIRCLE, season + 1, { carryAssignments: true });

  const carried = await client.query(
    `SELECT pe.full_name, p.availability, p.available_from, p.available_to, p.travel_preference
     FROM public.participations p JOIN public.people pe ON pe.id = p.person_id
     WHERE p.count_year = $1 ORDER BY pe.full_name`,
    [season + 1]
  );
  assert.deepEqual(carried.rows, [
    { full_name: 'Ada', availability: null, available_from: null, available_to: null, travel_preference: null },
    { full_name: 'Grace', availability: null, available_from: null, available_to: null, travel_preference: null },
  ]);
  assert.deepEqual(
    [
      await scalar(client, 'SELECT COUNT(*)::INT FROM public.participation_companions WHERE count_year = $1', [season]),
      await scalar(client, 'SELECT COUNT(*)::INT FROM public.participation_companions WHERE count_year = $1', [season + 1]),
    ],
    [1, 0]
  );
});

test('an import fills availability and travel, and a later file without them keeps what is stored', async () => {
  const { db } = await dbWithCounters();

  await load(db, [
    { full_name: 'Ada', email: 'ada@example.com', available_from: '07:00', available_to: '13:30', travel_preference: 'either' },
    { full_name: 'Grace', email: 'grace@example.com', availability: 'full_day', travel_preference: 'drive' },
  ]);
  await load(db, [
    { full_name: 'Ada', email: 'ada@example.com', rsvp_status: 'confirmed' },
    { full_name: 'Grace', email: 'grace@example.com', counter_type: 'field' },
  ]);

  const ada = await rowOf(db, 'Ada');
  const grace = await rowOf(db, 'Grace');
  assert.deepEqual(
    [ada.availability, ada.available_from, ada.available_to, ada.travel_preference],
    ['partial', '07:00', '13:30', 'either']
  );
  assert.deepEqual(
    [grace.availability, grace.available_from, grace.available_to, grace.travel_preference],
    ['full_day', null, null, 'drive']
  );
});

test('an import window replaces both stored times, and a full day clears them', async () => {
  const { db } = await dbWithCounters();
  await load(db, [{ full_name: 'Ada', email: 'ada@example.com', available_from: '07:00', available_to: '13:30' }]);

  await load(db, [{ full_name: 'Ada', email: 'ada@example.com', availability: 'partial', available_to: '10:00' }]);
  const partial = await rowOf(db, 'Ada');
  await load(db, [{ full_name: 'Ada', email: 'ada@example.com', availability: 'full_day' }]);
  const full = await rowOf(db, 'Ada');

  assert.deepEqual([partial.available_from, partial.available_to], [null, '10:00']);
  assert.deepEqual([full.availability, full.available_from, full.available_to], ['full_day', null, null]);
});

test('an import row with a time is a partial day even when its answer says full day', async () => {
  const { db } = await dbWithCounters();

  await load(db, [{ full_name: 'Ada', email: 'ada@example.com', availability: 'full_day', available_from: '08:00' }]);

  const ada = await rowOf(db, 'Ada');
  assert.deepEqual([ada.availability, ada.available_from, ada.available_to], ['partial', '08:00', null]);
});

test('an import row with a window that ends before it starts is refused and imports nothing', async () => {
  const { db } = await dbWithCounters();

  await assert.rejects(
    load(db, [
      { full_name: 'Margaret', email: 'margaret@example.com' },
      { full_name: 'Ada', email: 'ada@example.com', available_from: '13:00', available_to: '07:00' },
    ]),
    (err) => err instanceof ImportedTimeWindowError && err.email === 'ada@example.com'
  );

  assert.equal((await db.getAssignments(CIRCLE)).some((row) => row.full_name === 'Margaret'), false);
});

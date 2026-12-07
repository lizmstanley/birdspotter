import { test } from 'node:test';
import type { DbClient } from './queryable.ts';
import assert from 'node:assert/strict';
import { BackupFormatError, PeopleWithoutEmailError } from './errors.ts';
import { openTestDb, scalar } from './testing/testDb.ts';
import type { CbcDb } from './cbcDb.ts';

const CIRCLE = 'INBL';
const POLYGON = { type: 'Polygon', coordinates: [[[0, 0], [0, 1], [1, 1], [0, 0]]] };

async function seededDb() {
  const ctx = await openTestDb();
  const { db, client } = ctx;
  await db.upsertFavoriteCircle({
    code: CIRCLE,
    name: 'Bloomington',
    center_lat: 39.1,
    center_lng: -86.5,
    setActive: true,
  });
  await db.importParticipants(
    CIRCLE,
    [
      { full_name: 'Ada Lovelace', email: 'ada@example.com', rsvp_status: 'confirmed', counter_type: 'both', area_code: '1A', note: 'Has a scope' },
      { full_name: 'Grace Hopper', email: 'grace@example.com', rsvp_status: 'undecided', area_code: '2B' },
    ],
    { updateExisting: true, isCurrentList: true }
  );
  await db.setAreaResultsReceived(CIRCLE, '1A', true);
  await db.setAreaCounted(CIRCLE, '2B', false);
  await db.setAreaCounterNote(CIRCLE, '1A', 'Meet at the boat launch.\nGate code is on the sign-up sheet.');
  await client.query(`UPDATE public.areas SET parent_area_code = '1A' WHERE code = '2B'`);
  await db.upsertCircleBoundaries(CIRCLE, [{ code: '1A', name: 'North', geometry: POLYGON }]);
  return ctx;
}

async function snapshot(db: CbcDb) {
  const assignments = await db.getAssignments(CIRCLE);
  return {
    circles: await db.getSavedCircles(),
    areas: await db.getAreas(CIRCLE),
    boundaries: await db.getCircleBoundaries(CIRCLE),
    assignments: assignments.map((a) => ({ ...a, participation_id: 0, person_id: 0 })),
    reminders: (await db.getNeedsReminder(CIRCLE)).map((r) => ({ ...r, person_id: 0 })),
  };
}

test('a backup restored into an empty database reproduces the roster and areas', async () => {
  const source = await seededDb();
  const backup = await source.db.exportJsonBackup();
  const target = await openTestDb();

  const counts = await target.db.importJsonBackup(backup);

  assert.deepEqual(counts, { people: 2, participations: 2, circles: 1 });
  assert.deepEqual(await snapshot(target.db), await snapshot(source.db));
  assert.equal(
    await scalar(target.client, `SELECT parent_area_code FROM public.areas WHERE code = '2B'`),
    '1A'
  );
});

test('an area note survives a backup and restore', async () => {
  const source = await seededDb();
  const target = await openTestDb();

  await target.db.importJsonBackup(await source.db.exportJsonBackup());

  const notes = (await target.db.getAreas(CIRCLE)).map((a) => [a.code, a.counter_note]);
  assert.deepEqual(notes, [['1A', 'Meet at the boat launch.\nGate code is on the sign-up sheet.'], ['2B', null]]);
});

test('a results email survives a backup and restore', async () => {
  const source = await seededDb();
  await source.db.updateCircleInfo(CIRCLE, { results_email: 'results@example.com' });
  const target = await openTestDb();

  await target.db.importJsonBackup(await source.db.exportJsonBackup());

  assert.equal((await target.db.getSavedCircles())[0].results_email, 'results@example.com');
});

test('an effort share choice survives a backup and restore', async () => {
  const source = await seededDb();
  const url = 'https://forms.example.test/f?h={hours}';
  await source.db.updateCircleInfo(CIRCLE, { effort_share: 'form', effort_form_url: url });
  const target = await openTestDb();

  await target.db.importJsonBackup(await source.db.exportJsonBackup());

  const [restored] = await target.db.getSavedCircles();
  assert.deepEqual([restored.effort_share, restored.effort_form_url], ['form', url]);
});

test('a backup from before the effort share choice keeps the choice already saved', async () => {
  const source = await seededDb();
  const backup = JSON.parse(await source.db.exportJsonBackup());
  delete backup.saved_circles[0].effort_share;
  delete backup.saved_circles[0].effort_form_url;
  const target = await seededDb();
  await target.db.updateCircleInfo(CIRCLE, { effort_share: 'none' });

  await target.db.importJsonBackup(JSON.stringify(backup));

  assert.equal((await target.db.getSavedCircles())[0].effort_share, 'none');
});

test('a restored form address that is not https restores as email', async () => {
  const source = await seededDb();
  const backup = JSON.parse(await source.db.exportJsonBackup());
  backup.saved_circles[0] = { ...backup.saved_circles[0], effort_share: 'form', effort_form_url: 'http://forms.example.test/f' };
  const target = await openTestDb();

  await target.db.importJsonBackup(JSON.stringify(backup));

  const [restored] = await target.db.getSavedCircles();
  assert.deepEqual([restored.effort_share, restored.effort_form_url], ['email', null]);
});

test('a backup made with compiler fields restores without them', async () => {
  const source = await seededDb();
  const backup = JSON.parse(await source.db.exportJsonBackup());
  backup.saved_circles[0] = { ...backup.saved_circles[0], compiler_name: 'Pat Compiler', compiler_email: 'pat@example.com' };
  const target = await openTestDb();

  await target.db.importJsonBackup(JSON.stringify(backup));

  const [restored] = await target.db.getSavedCircles();
  assert.equal(restored.code, CIRCLE);
  assert.ok(!(await target.db.exportJsonBackup()).includes('pat@example.com'));
});

test('a restored results email that is not one plain address is left empty', async () => {
  const source = await seededDb();
  const backup = JSON.parse(await source.db.exportJsonBackup());
  backup.saved_circles[0].results_email = 'results@example.com?cc=x@example.com';
  const target = await openTestDb();

  await target.db.importJsonBackup(JSON.stringify(backup));

  assert.equal((await target.db.getSavedCircles())[0].results_email, null);
});

test('a backup from before area notes restores with no note', async () => {
  const source = await seededDb();
  const backup = JSON.parse(await source.db.exportJsonBackup());
  for (const area of backup.areas) delete area.counter_note;
  const target = await openTestDb();

  await target.db.importJsonBackup(JSON.stringify(backup));

  const notes = (await target.db.getAreas(CIRCLE)).map((a) => [a.code, a.counter_note]);
  assert.deepEqual(notes, [['1A', null], ['2B', null]]);
});

test('a backup from before area notes keeps the notes already in the app', async () => {
  const { db } = await seededDb();
  const backup = JSON.parse(await db.exportJsonBackup());
  for (const area of backup.areas) delete area.counter_note;

  await db.importJsonBackup(JSON.stringify(backup));

  const notes = (await db.getAreas(CIRCLE)).map((a) => [a.code, a.counter_note]);
  assert.deepEqual(notes, [['1A', 'Meet at the boat launch.\nGate code is on the sign-up sheet.'], ['2B', null]]);
});

test('restoring a backup over the same circle replaces its roster without duplicates', async () => {
  const { db, client } = await seededDb();
  const backup = await db.exportJsonBackup();

  await db.importJsonBackup(backup);
  await db.importJsonBackup(backup);

  assert.equal(await scalar(client, 'SELECT COUNT(*)::INT FROM public.people'), 2);
  assert.equal(await scalar(client, 'SELECT COUNT(*)::INT FROM public.participations'), 2);
  assert.equal(await scalar(client, 'SELECT COUNT(*)::INT FROM public.notes'), 1);
});

test('person ids in the backup are remapped so every email and season stays with its person', async () => {
  const source = await seededDb();
  const backup = JSON.parse(await source.db.exportJsonBackup());
  const shift = 1000;
  for (const table of ['people', 'person_emails', 'participations', 'notes']) {
    for (const rec of backup[table]) {
      if (rec.person_id != null) rec.person_id += shift;
      if (table === 'people') rec.id += shift;
    }
  }
  const target = await openTestDb();

  await target.db.importJsonBackup(JSON.stringify(backup));

  const rows = await target.client.query<{ full_name: string; email: string; rsvp_status: string }>(
    `SELECT pe.full_name, e.email::TEXT AS email, p.rsvp_status::TEXT AS rsvp_status
     FROM public.people pe
     JOIN public.person_emails e ON e.person_id = pe.id
     JOIN public.participations p ON p.person_id = pe.id
     ORDER BY pe.full_name`
  );
  assert.deepEqual(rows.rows, [
    { full_name: 'Ada Lovelace', email: 'ada@example.com', rsvp_status: 'confirmed' },
    { full_name: 'Grace Hopper', email: 'grace@example.com', rsvp_status: 'undecided' },
  ]);
});

async function addCounterDetails(client: DbClient): Promise<void> {
  await client.exec(`
    UPDATE public.people SET ebird_username = 'AdaL', travel_preference = 'walk' WHERE full_name = 'Ada Lovelace';
    UPDATE public.participations SET travel_preference = 'drive', availability = 'partial',
      available_from = '05:00', available_to = '11:30'
    WHERE person_id = (SELECT id FROM public.people WHERE full_name = 'Ada Lovelace');
    UPDATE public.participations SET availability = 'full_day'
    WHERE person_id = (SELECT id FROM public.people WHERE full_name = 'Grace Hopper');
    UPDATE public.people SET roster_status = 'inactive' WHERE full_name = 'Grace Hopper';
    INSERT INTO public.person_status_history (circle_code, person_id, status, changed_on, reason)
      SELECT circle_code, id, 'inactive', '2026-03-14', 'Moving for a year' FROM public.people WHERE full_name = 'Grace Hopper';
    INSERT INTO public.participation_companions (circle_code, count_year, participation_id, companion_participation_id)
      SELECT circle_code, count_year, MIN(id), MAX(id) FROM public.participations GROUP BY circle_code, count_year;
    INSERT INTO public.notes (circle_code, person_id, body, author)
      SELECT circle_code, id, 'Can bring a spotting scope', 'counter' FROM public.people WHERE full_name = 'Grace Hopper';
  `);
}

async function counterDetails(client: DbClient) {
  const people = await client.query(
    `SELECT full_name, ebird_username::TEXT AS ebird_username, travel_preference::TEXT AS travel_preference
     FROM public.people ORDER BY full_name`
  );
  const history = await client.query(
    `SELECT pe.full_name, h.status::TEXT AS status, h.changed_on::TEXT AS changed_on, h.reason
     FROM public.person_status_history h JOIN public.people pe ON pe.id = h.person_id
     ORDER BY pe.full_name, h.id`
  );
  const seasons = await client.query(
    `SELECT pe.full_name, p.travel_preference::TEXT AS travel_preference, p.availability::TEXT AS availability,
            p.available_from::TEXT AS available_from, p.available_to::TEXT AS available_to
     FROM public.participations p JOIN public.people pe ON pe.id = p.person_id
     ORDER BY pe.full_name`
  );
  const companions = await client.query(
    `SELECT a.full_name AS first, b.full_name AS second
     FROM public.participation_companions c
     JOIN public.participations pa ON pa.id = c.participation_id JOIN public.people a ON a.id = pa.person_id
     JOIN public.participations pb ON pb.id = c.companion_participation_id JOIN public.people b ON b.id = pb.person_id`
  );
  const notes = await client.query('SELECT body, author::TEXT AS author FROM public.notes ORDER BY body');
  return {
    people: people.rows,
    history: history.rows,
    seasons: seasons.rows,
    companions: companions.rows,
    notes: notes.rows,
  };
}

test('every counter detail survives a backup and restore', async () => {
  const source = await seededDb();
  await addCounterDetails(source.client);
  const target = await openTestDb();

  await target.db.importJsonBackup(await source.db.exportJsonBackup());

  const restored = await counterDetails(target.client);
  assert.deepEqual(restored, await counterDetails(source.client));
  assert.deepEqual(restored.history, [
    { full_name: 'Ada Lovelace', status: 'active', changed_on: null, reason: null },
    { full_name: 'Grace Hopper', status: 'active', changed_on: null, reason: null },
    { full_name: 'Grace Hopper', status: 'inactive', changed_on: '2026-03-14', reason: 'Moving for a year' },
  ]);
  assert.deepEqual(restored.companions, [{ first: 'Ada Lovelace', second: 'Grace Hopper' }]);
  assert.deepEqual(restored.notes, [
    { body: 'Can bring a spotting scope', author: 'counter' },
    { body: 'Has a scope', author: 'compiler' },
  ]);
});

test('a companion link restores lower id first when new ids come out in the other order', async () => {
  const source = await seededDb();
  await addCounterDetails(source.client);
  const backup = JSON.parse(await source.db.exportJsonBackup());
  backup.participations.reverse();
  const target = await openTestDb();

  await target.db.importJsonBackup(JSON.stringify(backup));

  const link = await target.client.query<{ first: string; second: string }>(
    `SELECT a.full_name AS first, b.full_name AS second
     FROM public.participation_companions c
     JOIN public.participations pa ON pa.id = c.participation_id JOIN public.people a ON a.id = pa.person_id
     JOIN public.participations pb ON pb.id = c.companion_participation_id JOIN public.people b ON b.id = pb.person_id`
  );
  assert.deepEqual(link.rows, [{ first: 'Grace Hopper', second: 'Ada Lovelace' }]);
});

test('a backup from before counter details restores with a starting status per person and compiler notes', async () => {
  const source = await seededDb();
  const backup = JSON.parse(await source.db.exportJsonBackup());
  delete backup.person_status_history;
  delete backup.participation_companions;
  for (const person of backup.people) {
    delete person.ebird_username;
    delete person.travel_preference;
  }
  for (const season of backup.participations) {
    for (const key of ['travel_preference', 'availability', 'available_from', 'available_to']) delete season[key];
  }
  for (const note of backup.notes) delete note.author;
  const target = await openTestDb();

  await target.db.importJsonBackup(JSON.stringify(backup));

  const restored = await counterDetails(target.client);
  assert.deepEqual(restored.history, [
    { full_name: 'Ada Lovelace', status: 'active', changed_on: null, reason: null },
    { full_name: 'Grace Hopper', status: 'active', changed_on: null, reason: null },
  ]);
  assert.deepEqual(restored.notes, [{ body: 'Has a scope', author: 'compiler' }]);
  assert.deepEqual(restored.companions, []);
});

test('a backup with a repeated season record id is refused, even when the first copy is skipped', async () => {
  const { db } = await seededDb();
  const backup = JSON.parse(await db.exportJsonBackup());
  backup.participations[0].person_id = -1;
  backup.participations[1].id = backup.participations[0].id;

  await assert.rejects(
    db.importJsonBackup(JSON.stringify(backup)),
    (err) => err instanceof BackupFormatError && err.table === 'participations'
  );
});

test('a backup that fails midway leaves the existing data untouched', async () => {
  const { db, client } = await seededDb();
  const backup = JSON.parse(await db.exportJsonBackup());
  backup.participations[0].rsvp_status = 'not_a_status';

  await assert.rejects(db.importJsonBackup(JSON.stringify(backup)), /not_a_status/);

  assert.equal(await scalar(client, 'SELECT COUNT(*)::INT FROM public.people'), 2);
  assert.equal(await scalar(client, 'SELECT COUNT(*)::INT FROM public.participations'), 2);
});

test('a file that is not a backup is refused and changes nothing', async () => {
  const { db, client } = await seededDb();

  for (const [text, table] of [
    ['not json', null],
    ['[1, 2]', null],
    ['{"people": {"id": 1}}', 'people'],
    ['{"participations": ["x"]}', 'participations'],
  ] as const) {
    await assert.rejects(
      db.importJsonBackup(text),
      (err) => err instanceof BackupFormatError && err.table === table
    );
  }

  assert.equal(await scalar(client, 'SELECT COUNT(*)::INT FROM public.people'), 2);
});

test('the restore count leaves out season records whose person is not in the backup', async () => {
  const { db } = await seededDb();
  const backup = JSON.parse(await db.exportJsonBackup());
  backup.participations[0].person_id = -1;

  const counts = await db.importJsonBackup(JSON.stringify(backup));

  assert.deepEqual(counts, { people: 2, participations: 1, circles: 1 });
});

test('the restore count leaves out a second season record for the same person and year', async () => {
  const { db } = await seededDb();
  const backup = JSON.parse(await db.exportJsonBackup());
  backup.participations.push({ ...backup.participations[0], id: -1 });

  const counts = await db.importJsonBackup(JSON.stringify(backup));

  assert.deepEqual(counts, { people: 2, participations: 2, circles: 1 });
});

test('an older backup without area flags keeps the flags already in the app', async () => {
  const { db } = await seededDb();
  const backup = JSON.parse(await db.exportJsonBackup());
  for (const area of backup.areas) {
    delete area.is_counted;
    delete area.results_received;
  }

  await db.importJsonBackup(JSON.stringify(backup));

  const areas = await db.getAreas(CIRCLE);
  assert.deepEqual(
    areas.map((a) => [a.code, a.is_counted, a.results_received]),
    [['1A', true, true], ['2B', false, false]]
  );
});

test('a backup that names the current list after the Google Group still restores it', async () => {
  const { db, client } = await seededDb();
  const backup = JSON.parse(await db.exportJsonBackup());
  for (const email of backup.person_emails) {
    email.in_google_group = email.on_current_list;
    delete email.on_current_list;
  }
  await client.query('UPDATE public.person_emails SET on_current_list = FALSE');

  await db.importJsonBackup(JSON.stringify(backup));

  assert.equal(await scalar(client, 'SELECT COUNT(*)::INT FROM public.person_emails WHERE on_current_list'), 2);
});

test('restoring keeps outlines of areas that the backup does not mention', async () => {
  const { db } = await seededDb();
  const backup = JSON.parse(await db.exportJsonBackup());
  backup.circle_boundaries = [];

  await db.importJsonBackup(JSON.stringify(backup));

  assert.equal((await db.getCircleBoundaries(CIRCLE)).length, 1);
});

test('results received in an earlier season survive a backup round trip', async () => {
  const source = await seededDb();
  const { db } = source;
  const season = (await db.getSavedCircles())[0].current_year as number;
  await db.rolloverSeason(CIRCLE, season + 1, { carryAssignments: false });
  await db.setAreaResultsReceived(CIRCLE, '2B', true);
  const target = await openTestDb();

  await target.db.importJsonBackup(await db.exportJsonBackup());

  const rows = await target.client.query<{ count_year: number; area_code: string }>(
    'SELECT count_year, area_code FROM public.area_results ORDER BY count_year, area_code'
  );
  assert.deepEqual(rows.rows, [
    { count_year: season, area_code: '1A' },
    { count_year: season + 1, area_code: '2B' },
  ]);
});

test('a backup from before results were tracked by season marks them for the current season', async () => {
  const source = await seededDb();
  const backup = JSON.parse(await source.db.exportJsonBackup());
  delete backup.area_results;
  for (const area of backup.areas) area.results_received = area.code === '2B';
  const target = await openTestDb();

  await target.db.importJsonBackup(JSON.stringify(backup));

  assert.deepEqual(
    (await target.db.getAreas(CIRCLE)).map((a) => [a.code, a.results_received]),
    [['1A', false], ['2B', true]]
  );
  assert.equal(await scalar(target.client, 'SELECT COUNT(*)::INT FROM public.area_results'), 1);
});

test('restoring a backup from before seasons clears results the app had marked', async () => {
  const source = await seededDb();
  const backup = JSON.parse(await source.db.exportJsonBackup());
  delete backup.area_results;
  for (const area of backup.areas) area.results_received = false;
  const target = await seededDb();
  await target.db.setAreaResultsReceived(CIRCLE, '2B', true);

  await target.db.importJsonBackup(JSON.stringify(backup));

  assert.deepEqual(
    (await target.db.getAreas(CIRCLE)).map((a) => a.results_received),
    [false, false]
  );
});

const PAPER_PARTY = {
  party_id: 'paper-1',
  area_code: '1A',
  start_time: Date.parse('2026-12-19T07:30:00-05:00'),
  stop_time: Date.parse('2026-12-19T16:15:00-05:00'),
  participants: 3,
  car_hours: 4.25,
  foot_hours: 3.5,
  feeder_hours: 0,
  car_miles: 41.2,
  foot_miles: 2.75,
};

test('parties survive a backup and restore', async () => {
  const source = await seededDb();
  await source.db.saveParty(CIRCLE, PAPER_PARTY);
  const target = await openTestDb();

  await target.db.importJsonBackup(await source.db.exportJsonBackup());

  assert.deepEqual(await target.db.getCurrentParties(CIRCLE), [PAPER_PARTY]);
});

test('a restore replaces the circle parties with the backup parties', async () => {
  const { db } = await seededDb();
  await db.saveParty(CIRCLE, PAPER_PARTY);
  const backup = await db.exportJsonBackup();
  await db.saveParty(CIRCLE, { ...PAPER_PARTY, party_id: 'paper-2' });

  await db.importJsonBackup(backup);

  assert.deepEqual((await db.getCurrentParties(CIRCLE)).map((p) => p.party_id), ['paper-1']);
});

const ROUTE = { type: 'MultiLineString', coordinates: [[[-86.5, 39.1], [-86.49, 39.11]]] };

function routeOf(client: DbClient, partyId: string): Promise<unknown> {
  return scalar(client, 'SELECT route_geojson FROM public.parties WHERE party_id = $1', [partyId]);
}

test('a party route survives a backup and restore', async () => {
  const source = await seededDb();
  await source.db.saveParty(CIRCLE, PAPER_PARTY);
  await source.client.query('UPDATE public.parties SET route_geojson = $1::jsonb', [JSON.stringify(ROUTE)]);
  const target = await openTestDb();

  await target.db.importJsonBackup(await source.db.exportJsonBackup());

  assert.deepEqual(await routeOf(target.client, PAPER_PARTY.party_id), ROUTE);
});

test('a backup from before routes restores its parties with no route', async () => {
  const source = await seededDb();
  await source.db.saveParty(CIRCLE, PAPER_PARTY);
  const backup = JSON.parse(await source.db.exportJsonBackup());
  for (const row of backup.parties) delete row.route_geojson;
  const target = await openTestDb();

  await target.db.importJsonBackup(JSON.stringify(backup));

  assert.deepEqual(await target.db.getCurrentParties(CIRCLE), [PAPER_PARTY]);
  assert.equal(await routeOf(target.client, PAPER_PARTY.party_id), null);
});

const emailFlags = (client: DbClient) =>
  client
    .query<{ email: string; is_primary: boolean; is_group_email: boolean }>(
      'SELECT email, is_primary, is_group_email FROM public.person_emails ORDER BY email'
    )
    .then((res) => res.rows.map((row) => [row.email, row.is_primary, row.is_group_email]));

test('a Google Group email and whether the compiler chose it survive a backup and restore', async () => {
  const source = await seededDb();
  await source.client.query(
    `UPDATE public.person_emails
     SET is_group_email = (email = 'ada@example.com'), is_group_email_chosen = (email = 'ada@example.com')`
  );
  const target = await openTestDb();

  await target.db.importJsonBackup(await source.db.exportJsonBackup());

  assert.deepEqual(await emailFlags(target.client), [
    ['ada@example.com', true, true],
    ['grace@example.com', true, false],
  ]);
  assert.equal(await scalar(target.client, 'SELECT COUNT(*)::INT FROM public.person_emails WHERE is_group_email_chosen'), 1);
});

test('a backup from before group emails restores with none marked and gives each person a primary', async () => {
  const { db, client } = await seededDb();
  const backup = JSON.parse(await db.exportJsonBackup());
  const ada = backup.person_emails.find((e: { email: string }) => e.email === 'ada@example.com');
  backup.person_emails.push({ ...ada, id: -1, email: 'ada.alt@example.com', is_primary: false });
  for (const email of backup.person_emails) {
    delete email.is_group_email;
    email.is_primary = false;
  }

  await db.importJsonBackup(JSON.stringify(backup));

  assert.deepEqual(await emailFlags(client), [
    ['ada.alt@example.com', false, false],
    ['ada@example.com', true, false],
    ['grace@example.com', true, false],
  ]);
});

test('a backup with people who have no email is refused, names them, and changes nothing', async () => {
  const { db, client } = await seededDb();
  const backup = JSON.parse(await db.exportJsonBackup());
  backup.people.push({ ...backup.people[0], id: -1, full_name: 'Zed No Email' });
  backup.people.push({ ...backup.people[0], id: -2, full_name: 'Bea No Email' });
  await client.query(`UPDATE public.people SET full_name = 'Before Restore' WHERE full_name = 'Ada Lovelace'`);

  await assert.rejects(
    db.importJsonBackup(JSON.stringify(backup)),
    (err) => err instanceof PeopleWithoutEmailError && err.fullNames.join() === 'Bea No Email,Zed No Email'
  );

  assert.equal(await scalar(client, 'SELECT COUNT(*)::INT FROM public.people'), 2);
  assert.equal(await scalar(client, `SELECT COUNT(*)::INT FROM public.people WHERE full_name = 'Before Restore'`), 1);
});

test('a restore checks and backfills only the people it copies', async () => {
  const { db, client } = await seededDb();
  const backup = await db.exportJsonBackup();
  await db.upsertFavoriteCircle({ code: 'MNBL', name: 'Other', center_lat: 44.8, center_lng: -93.3 });
  await client.exec(`
    INSERT INTO public.people (circle_code, full_name) VALUES ('MNBL', 'Outside No Email'), ('MNBL', 'Outside No Primary');
    INSERT INTO public.person_emails (circle_code, person_id, email)
      SELECT 'MNBL', id, 'outside@example.com' FROM public.people WHERE full_name = 'Outside No Primary';
  `);

  await db.importJsonBackup(backup);

  assert.equal(await scalar(client, `SELECT is_primary FROM public.person_emails WHERE email = 'outside@example.com'`), false);
});

test('a backup with two people under one id is refused', async () => {
  const { db, client } = await seededDb();
  const backup = JSON.parse(await db.exportJsonBackup());
  backup.people.push({ ...backup.people[0], full_name: 'Same Id' });

  await assert.rejects(
    db.importJsonBackup(JSON.stringify(backup)),
    (err) => err instanceof BackupFormatError && err.table === 'people'
  );

  assert.equal(await scalar(client, 'SELECT COUNT(*)::INT FROM public.people'), 2);
});

const areasOf = (client: DbClient) =>
  client
    .query<{ full_name: string; area_code: string; is_area_leader: boolean }>(
      `SELECT pe.full_name, pa.area_code, pa.is_area_leader
       FROM public.participation_areas pa
       JOIN public.participations p ON p.id = pa.participation_id
       JOIN public.people pe ON pe.id = p.person_id
       ORDER BY pe.full_name, pa.area_code`
    )
    .then((res) => res.rows);

test('every area a person covers and its leader mark survive a backup and restore', async () => {
  const source = await seededDb();
  const [ada] = await source.db.getAssignments(CIRCLE);
  await source.db.addArea(ada.participation_id, '2B');
  await source.db.setAreaLeader(ada.participation_id, '2B', true);
  const target = await openTestDb();

  await target.db.importJsonBackup(await source.db.exportJsonBackup());

  assert.deepEqual(await areasOf(target.client), [
    { full_name: 'Ada Lovelace', area_code: '1A', is_area_leader: false },
    { full_name: 'Ada Lovelace', area_code: '2B', is_area_leader: true },
    { full_name: 'Grace Hopper', area_code: '2B', is_area_leader: false },
  ]);
});

test('a backup from before several areas per season restores each season record with its one area', async () => {
  const source = await seededDb();
  const backup = JSON.parse(await source.db.exportJsonBackup());
  const adaId = backup.people.find((p: { full_name: string }) => p.full_name === 'Ada Lovelace').id;
  delete backup.participation_areas;
  for (const season of backup.participations) {
    season.assigned_area_code = season.person_id === adaId ? '1A' : '2B';
    season.is_area_leader = season.person_id === adaId;
    delete season.id;
  }
  const target = await openTestDb();

  await target.db.importJsonBackup(JSON.stringify(backup));

  assert.deepEqual(await areasOf(target.client), [
    { full_name: 'Ada Lovelace', area_code: '1A', is_area_leader: true },
    { full_name: 'Grace Hopper', area_code: '2B', is_area_leader: false },
  ]);
});

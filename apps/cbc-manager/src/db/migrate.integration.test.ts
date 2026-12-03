import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { DbClient } from './queryable.ts';
import { LegacyMigrationError, PeopleWithoutEmailError, SchemaTooNewError } from './errors.ts';
import { dbOver, initBefore, migrations, openMemoryClient, openTestDb, scalar, viewsSql } from './testing/testDb.ts';

const versionsOf = (client: DbClient) =>
  client
    .query<{ version: number }>('SELECT version FROM public.schema_version ORDER BY version')
    .then((res) => res.rows.map((row) => row.version));

async function openUnversionedClient(): Promise<DbClient> {
  const client = await openMemoryClient();
  await client.exec(migrations[0].sql);
  await client.exec(`
    ALTER TABLE public.areas DROP COLUMN is_counted, DROP COLUMN results_received;
    ALTER TABLE public.saved_circles
      DROP COLUMN compiler_name, DROP COLUMN compiler_email, DROP COLUMN count_date, DROP COLUMN audubon_url;
    ALTER TABLE public.person_emails RENAME COLUMN on_current_list TO in_google_group;
    ALTER TABLE public.participations
      DROP CONSTRAINT participations_circle_code_assigned_area_code_fkey,
      ADD CONSTRAINT participations_circle_code_assigned_area_code_fkey
        FOREIGN KEY (circle_code, assigned_area_code)
        REFERENCES public.areas(circle_code, code) ON DELETE SET NULL;
    INSERT INTO public.saved_circles (code, name, center_lat, center_lng, is_active)
      VALUES ('INBL', 'Bloomington', 39.1, -86.5, TRUE);
    INSERT INTO public.count_years (circle_code, year, is_current) VALUES ('INBL', 2026, TRUE);
    INSERT INTO public.areas (circle_code, code, sort_order) VALUES ('INBL', '1A', 10);
    INSERT INTO public.people (circle_code, full_name) VALUES ('INBL', 'Ada Lovelace');
    INSERT INTO public.person_emails (circle_code, person_id, email, in_google_group)
      VALUES ('INBL', 1, 'ada@example.com', TRUE);
    INSERT INTO public.participations (circle_code, count_year, person_id, rsvp_status, assigned_area_code)
      VALUES ('INBL', 2026, 1, 'confirmed', '1A');
  `);
  return client;
}

test('a new database applies every migration and the views', async () => {
  const { client } = await openTestDb();
  assert.deepEqual(await versionsOf(client), migrations.map((m) => m.version));
  assert.equal(await scalar(client, `SELECT COUNT(*)::INT FROM information_schema.views WHERE table_schema = 'public'`), 5);
});

test('the circle table keeps no Audubon compiler columns', async () => {
  const { client } = await openTestDb();
  const columns = `SELECT COUNT(*)::INT FROM information_schema.columns
    WHERE table_name = 'saved_circles' AND column_name IN ('compiler_name', 'compiler_email')`;
  assert.equal(await scalar(client, columns), 0);
});

test('opening an up-to-date database again keeps its data and versions', async () => {
  const { db, client } = await openTestDb();
  await db.upsertFavoriteCircle({ code: 'inbl', name: 'Bloomington', center_lat: 39.1, center_lng: -86.5 });

  await dbOver(client).init();

  assert.equal(await scalar(client, 'SELECT COUNT(*)::INT FROM public.saved_circles'), 1);
  assert.deepEqual(await versionsOf(client), migrations.map((m) => m.version));
});

test('a database from before versioning is upgraded and keeps its roster', async () => {
  const client = await openUnversionedClient();

  await dbOver(client).init();

  assert.deepEqual(await versionsOf(client), migrations.map((m) => m.version));
  assert.equal(
    await scalar(client, `SELECT on_current_list FROM public.person_emails WHERE email = 'ada@example.com'`),
    true
  );
  assert.equal(await scalar(client, `SELECT is_counted FROM public.areas WHERE code = '1A'`), true);
  assert.equal(await scalar(client, `SELECT COUNT(*)::INT FROM public.participations`), 1);
});

test('results already marked received move to the current season', async () => {
  const client = await openMemoryClient();
  await client.exec(migrations[0].sql);
  await client.exec(`
    INSERT INTO public.saved_circles (code, name, center_lat, center_lng) VALUES ('INBL', 'Bloomington', 39.1, -86.5);
    INSERT INTO public.count_years (circle_code, year, is_current) VALUES ('INBL', 2025, FALSE), ('INBL', 2026, TRUE);
    INSERT INTO public.areas (circle_code, code, sort_order, results_received) VALUES
      ('INBL', '1A', 10, TRUE), ('INBL', '2B', 20, FALSE);
  `);

  await dbOver(client).init();

  const moved = await client.query<{ count_year: number; area_code: string }>(
    'SELECT count_year, area_code FROM public.area_results'
  );
  assert.deepEqual(moved.rows, [{ count_year: 2026, area_code: '1A' }]);
  assert.equal(await scalar(client, `SELECT COUNT(*)::INT FROM information_schema.columns WHERE table_name = 'areas' AND column_name = 'results_received'`), 0);
});

test('after the upgrade, deleting an area clears only the assignment', async () => {
  const client = await openUnversionedClient();
  const db = dbOver(client);
  await db.init();

  await db.deleteArea('INBL', '1A');

  assert.equal(await scalar(client, 'SELECT circle_code FROM public.participations'), 'INBL');
  assert.equal(await scalar(client, 'SELECT COUNT(*)::INT FROM public.participation_areas'), 0);
});

test('a database upgraded by a newer app is refused and left alone', async () => {
  const { client } = await openTestDb();
  await client.query(`INSERT INTO public.schema_version (version, name) VALUES (99, 'from_the_future')`);

  await assert.rejects(
    dbOver(client).init(),
    (err) =>
      err instanceof SchemaTooNewError &&
      err.databaseVersion === 99 &&
      err.latestKnownVersion === migrations.length
  );
});

test('a migration that fails leaves no trace of itself', async () => {
  const { client } = await openTestDb();
  const failing = [
    ...migrations,
    {
      version: migrations.length + 1,
      name: 'half_done',
      sql: 'CREATE TABLE public.half_done (id INT); SELECT 1/0;',
    },
  ];

  await assert.rejects(dbOver(client, failing).init(), /division by zero/);

  assert.equal(await scalar(client, `SELECT to_regclass('public.half_done') IS NULL`), true);
  assert.deepEqual(await versionsOf(client), migrations.map((m) => m.version));
});

async function openLegacyClient(rosterStatus: string): Promise<DbClient> {
  const client = await openMemoryClient();
  await client.exec(`
    CREATE TYPE public.roster_status AS ENUM ('active', 'inactive');
    CREATE TYPE public.rsvp_status AS ENUM ('confirmed', 'no_response');
    CREATE TYPE public.counter_type AS ENUM ('field', 'home_feeders');
    CREATE TYPE public.note_category AS ENUM ('general', 'warning');
    CREATE TABLE public.areas (
      code TEXT PRIMARY KEY, parent_area_code TEXT, sort_order INT, cities TEXT, roads TEXT,
      notable_spots TEXT, requires_special_access BOOLEAN DEFAULT FALSE, is_solo_reserved BOOLEAN DEFAULT FALSE,
      walking_friendly BOOLEAN, active_restrictions TEXT);
    CREATE TABLE public.count_years (
      year SMALLINT PRIMARY KEY, count_date DATE, is_current BOOLEAN, compiler_notes TEXT);
    CREATE TABLE public.people (
      id SERIAL PRIMARY KEY, full_name TEXT, roster_status TEXT, experience_level TEXT,
      prefers_hard_copy BOOLEAN DEFAULT FALSE, mailing_address TEXT, phone TEXT,
      first_year_participated INT, created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW());
    CREATE TABLE public.person_emails (
      id SERIAL PRIMARY KEY, person_id INT, email TEXT, is_primary BOOLEAN, in_google_group BOOLEAN,
      google_group_joined_at TIMESTAMPTZ, in_audubon_list BOOLEAN DEFAULT FALSE,
      is_bouncing BOOLEAN DEFAULT FALSE, notes TEXT, created_at TIMESTAMPTZ DEFAULT NOW());
    CREATE TABLE public.participations (
      id SERIAL PRIMARY KEY, count_year SMALLINT, person_id INT, rsvp_status TEXT, counter_type TEXT,
      assigned_area_code TEXT, preferred_area_codes TEXT[], willing_to_switch BOOLEAN,
      is_area_leader BOOLEAN DEFAULT FALSE, is_new_participant BOOLEAN DEFAULT FALSE, companions TEXT,
      submission_method TEXT, results_submitted BOOLEAN DEFAULT FALSE, results_submitted_at TIMESTAMPTZ,
      form_submitted_at TIMESTAMPTZ, raw_form_response JSONB,
      created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW());
    CREATE TABLE public.notes (
      id SERIAL PRIMARY KEY, person_id INT, area_code TEXT, count_year SMALLINT, category TEXT,
      body TEXT, is_pinned BOOLEAN DEFAULT FALSE, created_at TIMESTAMPTZ DEFAULT NOW());
    INSERT INTO public.areas (code, sort_order) VALUES ('1A', 10);
    INSERT INTO public.count_years (year, is_current) VALUES (2025, TRUE);
    INSERT INTO public.people (full_name, roster_status) VALUES ('Grace Hopper', '${rosterStatus}');
    INSERT INTO public.person_emails (person_id, email, is_primary, in_google_group)
      VALUES (1, 'grace@example.com', TRUE, TRUE);
    INSERT INTO public.participations (count_year, person_id, rsvp_status, counter_type, assigned_area_code)
      VALUES (2025, 1, 'confirmed', 'field', '1A');
    INSERT INTO public.notes (person_id, category, body) VALUES (1, 'general', 'Brings a scope');
  `);
  return client;
}

test('a single-circle database moves into one circle and later inserts get new ids', async () => {
  const client = await openLegacyClient('active');
  const db = dbOver(client);

  await db.init();

  const assignments = await db.getAssignments('LEGACY');
  assert.deepEqual(
    assignments.map((a) => [a.full_name, a.area, a.email, a.active_notes]),
    [['Grace Hopper', '1A', 'grace@example.com', '']]
  );
  assert.equal(await scalar(client, `SELECT on_current_list FROM public.person_emails`), true);
  assert.equal(await scalar(client, `SELECT to_regnamespace('legacy_single_circle') IS NULL`), true);
  const next = await client.query<{ id: number }>(
    `INSERT INTO public.people (circle_code, full_name) VALUES ('LEGACY', 'Next Person') RETURNING id`
  );
  assert.equal(next.rows[0].id, 2);
});

test('a single-circle database that cannot be moved keeps its old data', async () => {
  const client = await openLegacyClient('not_a_status');
  const db = dbOver(client);

  await assert.rejects(db.init(), (err) => err instanceof LegacyMigrationError);

  assert.equal(await scalar(client, `SELECT full_name FROM public.people`), 'Grace Hopper');
  assert.equal(await scalar(client, `SELECT to_regnamespace('legacy_single_circle') IS NULL`), true);
});

test('moving a single-circle database marks each only-listed email as the Google Group email', async () => {
  const client = await openLegacyClient('active');

  await dbOver(client).init();

  assert.equal(await scalar(client, `SELECT is_group_email FROM public.person_emails`), true);
});

test('moving a single-circle database gives a person with no primary their first email as primary', async () => {
  const client = await openLegacyClient('active');
  await client.exec(`
    INSERT INTO public.people (full_name, roster_status) VALUES ('Alan Turing', 'active');
    INSERT INTO public.person_emails (person_id, email, is_primary, in_google_group)
      VALUES (2, 'alan@example.com', FALSE, TRUE), (2, 'alan.alt@example.com', FALSE, TRUE);
  `);

  await dbOver(client).init();

  const flags = await client.query<{ email: string; is_primary: boolean; is_group_email: boolean }>(
    'SELECT email, is_primary, is_group_email FROM public.person_emails WHERE person_id = 2 ORDER BY id'
  );
  assert.deepEqual(
    flags.rows.map((row) => [row.email, row.is_primary, row.is_group_email]),
    [['alan@example.com', true, false], ['alan.alt@example.com', false, false]]
  );
});

test('a single-circle database with a person who has no email is not moved and names them', async () => {
  const client = await openLegacyClient('active');
  await client.exec(`INSERT INTO public.people (full_name, roster_status) VALUES ('Alan Turing', 'active')`);

  await assert.rejects(
    dbOver(client).init(),
    (err) =>
      err instanceof LegacyMigrationError &&
      err.cause instanceof PeopleWithoutEmailError &&
      err.cause.fullNames.join() === 'Alan Turing'
  );

  assert.equal(await scalar(client, `SELECT COUNT(*)::INT FROM public.people`), 2);
  assert.equal(await scalar(client, `SELECT to_regnamespace('legacy_single_circle') IS NULL`), true);
});

test('the group email migration marks only-listed emails and gives every person a primary', async () => {
  const client = await openMemoryClient();
  await initBefore(client, 'person_group_email');
  await client.exec(`
    INSERT INTO public.saved_circles (code, name, center_lat, center_lng) VALUES ('INBL', 'Bloomington', 39.1, -86.5);
    INSERT INTO public.people (id, circle_code, full_name) VALUES (1, 'INBL', 'One Listed'), (2, 'INBL', 'Two Listed'), (3, 'INBL', 'No Primary');
    INSERT INTO public.person_emails (id, circle_code, person_id, email, is_primary, on_current_list) VALUES
      (10, 'INBL', 1, 'one@example.com', TRUE, FALSE),
      (11, 'INBL', 1, 'one.list@example.com', FALSE, TRUE),
      (12, 'INBL', 2, 'two@example.com', TRUE, TRUE),
      (13, 'INBL', 2, 'two.alt@example.com', FALSE, TRUE),
      (15, 'INBL', 3, 'three.alt@example.com', FALSE, FALSE),
      (14, 'INBL', 3, 'three@example.com', FALSE, FALSE);
  `);

  await dbOver(client).init();

  const flags = await client.query<{ email: string; is_primary: boolean; is_group_email: boolean }>(
    'SELECT email, is_primary, is_group_email FROM public.person_emails ORDER BY id'
  );
  assert.deepEqual(flags.rows.map((row) => [row.email, row.is_primary, row.is_group_email]), [
    ['one@example.com', true, false],
    ['one.list@example.com', false, true],
    ['two@example.com', true, false],
    ['two.alt@example.com', false, false],
    ['three@example.com', true, false],
    ['three.alt@example.com', false, false],
  ]);
  await assert.rejects(
    client.query(`UPDATE public.person_emails SET is_group_email = TRUE WHERE person_id = 2`),
    /uq_person_group_email/
  );
});

test('moving a single-circle database gives each person a status history row from their status', async () => {
  const client = await openLegacyClient('inactive');

  await dbOver(client).init();

  const history = await client.query<{ person_id: number; status: string; changed_on: Date | null }>(
    'SELECT person_id, status::TEXT AS status, changed_on FROM public.person_status_history'
  );
  assert.deepEqual(history.rows, [{ person_id: 1, status: 'inactive', changed_on: null }]);
});

test('the counter records migration starts each status history and marks existing notes as the compiler\'s', async () => {
  const client = await openMemoryClient();
  await initBefore(client, 'counter_records');
  await client.exec(`
    INSERT INTO public.saved_circles (code, name, center_lat, center_lng) VALUES ('INBL', 'Bloomington', 39.1, -86.5);
    INSERT INTO public.people (id, circle_code, full_name, roster_status) VALUES
      (1, 'INBL', 'Ada Lovelace', 'active'), (2, 'INBL', 'Grace Hopper', 'moved_away');
    INSERT INTO public.notes (circle_code, person_id, body) VALUES ('INBL', 1, 'Has a scope');
  `);

  await dbOver(client).init();

  const history = await client.query<{ person_id: number; status: string; changed_on: Date | null }>(
    'SELECT person_id, status::TEXT AS status, changed_on FROM public.person_status_history ORDER BY person_id'
  );
  assert.deepEqual(history.rows, [
    { person_id: 1, status: 'active', changed_on: null },
    { person_id: 2, status: 'moved_away', changed_on: null },
  ]);
  assert.equal(await scalar(client, 'SELECT author::TEXT FROM public.notes'), 'compiler');
});

test('the participation areas migration keeps each area and leader mark and drops the old columns', async () => {
  const client = await openMemoryClient();
  await initBefore(client, 'participation_areas');
  await client.exec(`
    CREATE VIEW public.v_current_assignments AS SELECT assigned_area_code, is_area_leader FROM public.participations;
    INSERT INTO public.saved_circles (code, name, center_lat, center_lng) VALUES ('INBL', 'Bloomington', 39.1, -86.5);
    INSERT INTO public.count_years (circle_code, year, is_current) VALUES ('INBL', 2026, TRUE);
    INSERT INTO public.areas (circle_code, code, sort_order) VALUES ('INBL', '1A', 10);
    INSERT INTO public.people (id, circle_code, full_name) VALUES (1, 'INBL', 'Ada'), (2, 'INBL', 'Grace');
    INSERT INTO public.participations (circle_code, count_year, person_id, rsvp_status, assigned_area_code, is_area_leader)
      VALUES ('INBL', 2026, 1, 'confirmed', '1A', TRUE), ('INBL', 2026, 2, 'confirmed', NULL, FALSE);
  `);

  await dbOver(client).init();

  const areas = await client.query<{ person_id: number; area_code: string; is_area_leader: boolean }>(
    `SELECT p.person_id, pa.area_code, pa.is_area_leader
     FROM public.participation_areas pa JOIN public.participations p ON p.id = pa.participation_id`
  );
  assert.deepEqual(areas.rows, [{ person_id: 1, area_code: '1A', is_area_leader: true }]);
  assert.equal(
    await scalar(
      client,
      `SELECT COUNT(*)::INT FROM information_schema.columns
       WHERE table_name = 'participations' AND column_name IN ('assigned_area_code', 'is_area_leader')`
    ),
    0
  );
});

test('views alone can be re-applied to a current database', async () => {
  const { client } = await openTestDb();
  await client.exec(viewsSql);
  assert.equal(await scalar(client, `SELECT COUNT(*)::INT FROM public.v_open_areas`), 0);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MergeAcrossCirclesError, MergeSamePersonError } from './errors.ts';
import { openTestDb, scalar } from './testing/testDb.ts';
import type { CbcDb } from './cbcDb.ts';
import type { DbClient } from './queryable.ts';

const ADA = 1;
const ADA_TOO = 2;
const BEA = 3;
const CY = 4;
const ZED = 9;

/**
 * Ada (1) and Ada too (2) are one counter. Both have a 2026 record, linked to each other and to Bea;
 * Ada too is also linked to Cy. Ada has 2025, Ada too has 2024.
 */
async function rosterWithTwoAdas(): Promise<{ db: CbcDb; client: DbClient }> {
  const ctx = await openTestDb();
  await ctx.client.exec(`
    INSERT INTO public.saved_circles (code, name, center_lat, center_lng) VALUES
      ('INBL', 'Bloomington', 39.1, -86.5), ('MNBL', 'Bloomington MN', 44.8, -93.3);
    INSERT INTO public.count_years (circle_code, year, is_current) VALUES
      ('INBL', 2024, FALSE), ('INBL', 2025, FALSE), ('INBL', 2026, TRUE), ('MNBL', 2026, TRUE);
    INSERT INTO public.areas (circle_code, code, sort_order) VALUES ('INBL', 'A', 1), ('INBL', 'B', 2), ('INBL', 'C', 3);
    INSERT INTO public.people (id, circle_code, full_name, phone, travel_preference, first_year_participated, ebird_username) VALUES
      (1, 'INBL', 'Ada Lovelace', NULL, 'walk', 2025, 'adal'),
      (2, 'INBL', 'Ada L', '812-555-0100', 'drive', 2024, 'adalove'),
      (3, 'INBL', 'Bea Example', NULL, NULL, NULL, NULL),
      (4, 'INBL', 'Cy Example', NULL, NULL, NULL, NULL),
      (9, 'MNBL', 'Zed Example', NULL, NULL, NULL, NULL);
    INSERT INTO public.person_emails (circle_code, person_id, email, is_primary, is_group_email, is_group_email_chosen) VALUES
      ('INBL', 1, 'ada@example.com', TRUE, FALSE, FALSE),
      ('INBL', 2, 'ada@home.example.com', TRUE, TRUE, TRUE),
      ('INBL', 2, 'ada.old@example.com', FALSE, FALSE, FALSE),
      ('INBL', 3, 'bea@example.com', TRUE, FALSE, FALSE),
      ('INBL', 4, 'cy@example.com', TRUE, FALSE, FALSE),
      ('MNBL', 9, 'zed@example.com', TRUE, FALSE, FALSE);
    INSERT INTO public.participations (id, circle_code, count_year, person_id, rsvp_status, availability) VALUES
      (10, 'INBL', 2025, 1, 'confirmed', NULL),
      (11, 'INBL', 2026, 1, 'no_response', NULL),
      (20, 'INBL', 2024, 2, 'confirmed', NULL),
      (21, 'INBL', 2026, 2, 'confirmed', 'full_day'),
      (30, 'INBL', 2026, 3, 'confirmed', NULL),
      (31, 'INBL', 2026, 4, 'confirmed', NULL);
    INSERT INTO public.participation_areas (circle_code, count_year, participation_id, area_code, is_area_leader) VALUES
      ('INBL', 2025, 10, 'A', FALSE),
      ('INBL', 2026, 11, 'B', FALSE),
      ('INBL', 2024, 20, 'C', FALSE),
      ('INBL', 2026, 21, 'B', TRUE),
      ('INBL', 2026, 21, 'C', FALSE);
    INSERT INTO public.participation_companions (circle_code, count_year, participation_id, companion_participation_id) VALUES
      ('INBL', 2026, 11, 21), ('INBL', 2026, 11, 30), ('INBL', 2026, 21, 30), ('INBL', 2026, 21, 31);
    INSERT INTO public.notes (circle_code, person_id, count_year, author, body) VALUES
      ('INBL', 2, 2026, 'counter', 'Prefers mornings');
    INSERT INTO public.person_status_history (circle_code, person_id, status, reason) VALUES
      ('INBL', 1, 'active', 'Joined'), ('INBL', 2, 'inactive', 'Moved for a year');
  `);
  return ctx;
}

async function companionPairs(client: DbClient): Promise<string[]> {
  const res = await client.query<{ pair: string }>(
    `SELECT participation_id || '-' || companion_participation_id AS pair
     FROM public.participation_companions ORDER BY participation_id, companion_participation_id`
  );
  return res.rows.map((row) => row.pair);
}

test('a merge moves every season, email, note, and history entry to the kept person and deletes the other', async () => {
  const { db, client } = await rosterWithTwoAdas();

  await db.mergePeople(ADA, ADA_TOO, { dropped_rsvp_years: [2026], ebird_username_from: 'dropped' });

  const history = await db.getPersonHistory(ADA);
  assert.equal(await db.getPersonHistory(ADA_TOO), null);
  assert.deepEqual(
    history?.seasons.map((s) => [s.count_year, s.participation_id, s.rsvp_status, s.availability, s.areas]),
    [
      [2026, 21, 'confirmed', 'full_day', [{ area_code: 'B', is_area_leader: true }, { area_code: 'C', is_area_leader: false }]],
      [2025, 10, 'confirmed', null, [{ area_code: 'A', is_area_leader: false }]],
      [2024, 20, 'confirmed', null, [{ area_code: 'C', is_area_leader: false }]],
    ]
  );
  assert.deepEqual(
    history?.emails.map((e) => [e.email, e.is_primary, e.is_group_email, e.is_group_email_chosen]),
    [
      ['ada@example.com', true, false, false],
      ['ada.old@example.com', false, false, false],
      ['ada@home.example.com', false, true, true],
    ]
  );
  assert.deepEqual(
    history?.person_notes.map((n) => [n.author, n.body]),
    [['compiler', 'Merged from Ada L']]
  );
  assert.deepEqual(history?.seasons[0].notes.map((n) => n.body), ['Prefers mornings']);
  assert.deepEqual(history?.status_history.map((h) => h.reason), ['Moved for a year', 'Joined']);
  assert.deepEqual(await companionPairs(client), ['21-30', '21-31']);
  assert.equal(history?.person.ebird_username, 'adalove');
});

test('the kept person keeps their details and fills empty ones from the other, with the earlier first year', async () => {
  const { db } = await rosterWithTwoAdas();

  await db.mergePeople(ADA, ADA_TOO, { dropped_rsvp_years: [], ebird_username_from: 'kept' });

  const person = (await db.getPersonHistory(ADA))?.person;
  assert.deepEqual(
    [person?.full_name, person?.phone, person?.travel_preference, person?.first_year_participated, person?.ebird_username],
    ['Ada Lovelace', '812-555-0100', 'walk', 2024, 'adal']
  );
});

test('the kept RSVP wins a shared season by default, with areas joined and a leader mark from either', async () => {
  const { db, client } = await rosterWithTwoAdas();

  await db.mergePeople(ADA, ADA_TOO, { dropped_rsvp_years: [], ebird_username_from: 'kept' });

  const season = (await db.getPersonHistory(ADA))?.seasons.find((s) => s.count_year === 2026);
  assert.deepEqual(
    [season?.participation_id, season?.rsvp_status, season?.availability, season?.areas],
    [11, 'no_response', null, [{ area_code: 'B', is_area_leader: true }, { area_code: 'C', is_area_leader: false }]]
  );
  assert.deepEqual(await companionPairs(client), ['11-30', '11-31']);
});

test('the kept person Google Group email stays and the other one loses its mark', async () => {
  const { db, client } = await rosterWithTwoAdas();
  await client.query(`UPDATE public.person_emails SET is_group_email = TRUE WHERE email = 'ada@example.com'`);

  await db.mergePeople(ADA, ADA_TOO, { dropped_rsvp_years: [], ebird_username_from: 'kept' });

  const groupEmails = (await db.getPersonHistory(ADA))?.emails.filter((e) => e.is_group_email).map((e) => e.email);
  assert.deepEqual(groupEmails, ['ada@example.com']);
});

test('an eBird username comes from the other person when the chosen side has none', async () => {
  const { db, client } = await rosterWithTwoAdas();
  await client.query('UPDATE public.people SET ebird_username = NULL WHERE id = $1', [ADA]);

  await db.mergePeople(ADA, ADA_TOO, { dropped_rsvp_years: [], ebird_username_from: 'kept' });

  assert.equal((await db.getPersonHistory(ADA))?.person.ebird_username, 'adalove');
});

test('a merge that fails partway changes nothing', async () => {
  const { db, client } = await rosterWithTwoAdas();
  await client.exec(`
    CREATE FUNCTION public.test_refuse_note() RETURNS TRIGGER LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'test: notes refused'; END $$;
    CREATE TRIGGER test_refuse_note BEFORE INSERT ON public.notes FOR EACH ROW EXECUTE FUNCTION public.test_refuse_note();
  `);

  await assert.rejects(db.mergePeople(ADA, ADA_TOO, { dropped_rsvp_years: [2026], ebird_username_from: 'dropped' }), /notes refused/);

  const dropped = await db.getPersonHistory(ADA_TOO);
  assert.deepEqual(dropped?.seasons.map((s) => s.participation_id), [21, 20]);
  assert.equal(dropped?.emails.length, 2);
  assert.equal(dropped?.person.ebird_username, 'adalove');
  assert.equal(await scalar(client, 'SELECT COUNT(*)::INT FROM public.participation_areas WHERE participation_id = 11'), 1);
  assert.deepEqual(await companionPairs(client), ['11-21', '11-30', '21-30', '21-31']);
});

test('a person cannot be merged with themself or with someone in another circle', async () => {
  const { db } = await rosterWithTwoAdas();

  await assert.rejects(db.mergePeople(ADA, ADA, { dropped_rsvp_years: [], ebird_username_from: 'kept' }), MergeSamePersonError);
  await assert.rejects(db.mergePeople(ADA, ZED, { dropped_rsvp_years: [], ebird_username_from: 'kept' }), MergeAcrossCirclesError);

  assert.notEqual(await db.getPersonHistory(ZED), null);
});

test('merge candidates are the other people in the circle, by name, with their primary email', async () => {
  const { db } = await rosterWithTwoAdas();

  const candidates = await db.getMergeCandidates(ADA);

  assert.deepEqual(candidates, [
    { person_id: ADA_TOO, full_name: 'Ada L', email: 'ada@home.example.com' },
    { person_id: BEA, full_name: 'Bea Example', email: 'bea@example.com' },
    { person_id: CY, full_name: 'Cy Example', email: 'cy@example.com' },
  ]);
});

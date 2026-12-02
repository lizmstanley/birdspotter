import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { DbClient } from './queryable.ts';
import { openTestDb, scalar } from './testing/testDb.ts';

async function seasonsClient(): Promise<DbClient> {
  const { client } = await openTestDb();
  await client.exec(`
    INSERT INTO public.saved_circles (code, name, center_lat, center_lng) VALUES
      ('INBL', 'Bloomington', 39.1, -86.5), ('MNBL', 'Bloomington MN', 44.8, -93.3);
    INSERT INTO public.count_years (circle_code, year) VALUES ('INBL', 2025), ('INBL', 2026), ('MNBL', 2026);
    INSERT INTO public.people (id, circle_code, full_name) VALUES
      (1, 'INBL', 'Ada Lovelace'), (2, 'INBL', 'Grace Hopper'), (3, 'MNBL', 'Alan Turing');
    INSERT INTO public.participations (id, circle_code, count_year, person_id) VALUES
      (10, 'INBL', 2026, 1), (11, 'INBL', 2026, 2), (12, 'INBL', 2025, 2), (13, 'MNBL', 2026, 3);
  `);
  return client;
}

const link = (client: DbClient, circleCode: string, countYear: number, first: number, second: number) =>
  client.query(
    `INSERT INTO public.participation_companions (circle_code, count_year, participation_id, companion_participation_id)
     VALUES ($1, $2, $3, $4)`,
    [circleCode, countYear, first, second]
  );

test('two participations in one season can be linked once, lower id first', async () => {
  const client = await seasonsClient();

  await link(client, 'INBL', 2026, 10, 11);

  await assert.rejects(link(client, 'INBL', 2026, 11, 10), /check/);
  await assert.rejects(link(client, 'INBL', 2026, 10, 11), /pkey/);
});

test('participations from different seasons or circles cannot be linked', async () => {
  const client = await seasonsClient();

  await assert.rejects(link(client, 'INBL', 2026, 11, 12), /foreign key/);
  await assert.rejects(link(client, 'INBL', 2025, 11, 12), /foreign key/);
  await assert.rejects(link(client, 'INBL', 2026, 10, 13), /foreign key/);
});

test('deleting a participation removes its companion links', async () => {
  const client = await seasonsClient();
  await link(client, 'INBL', 2026, 10, 11);

  await client.query('DELETE FROM public.participations WHERE id = 11');

  assert.equal(await scalar(client, 'SELECT COUNT(*)::INT FROM public.participation_companions'), 0);
});

test('an availability window is allowed only for partial days and must end after it starts', async () => {
  const client = await seasonsClient();
  const setWindow = (availability: string | null, from: string | null, to: string | null) =>
    client.query(
      `UPDATE public.participations SET availability = $1::public.availability, available_from = $2, available_to = $3
       WHERE id = 10`,
      [availability, from, to]
    );

  await setWindow('partial', '05:00', '11:30');
  await setWindow('partial', '05:00', null);
  await setWindow('full_day', null, null);

  await assert.rejects(setWindow('full_day', '05:00', '11:30'), /participations_window_only_when_partial/);
  await assert.rejects(setWindow(null, '05:00', null), /participations_window_only_when_partial/);
  await assert.rejects(setWindow('partial', '11:30', '05:00'), /participations_window_order/);
});

test('an eBird username is unique per circle in any case, and many people may have none', async () => {
  const client = await seasonsClient();
  await client.query(`UPDATE public.people SET ebird_username = 'AdaL' WHERE id = 1`);

  await client.query(`UPDATE public.people SET ebird_username = 'adal' WHERE id = 3`);

  await assert.rejects(client.query(`UPDATE public.people SET ebird_username = 'adal' WHERE id = 2`), /uq_people_ebird_username/);
  await assert.rejects(client.query(`UPDATE public.people SET ebird_username = ' ' WHERE id = 2`), /check/);
  assert.equal(await scalar(client, 'SELECT COUNT(*)::INT FROM public.people WHERE ebird_username IS NULL'), 1);
});

test('a status history row must belong to a person in its circle and goes when the person goes', async () => {
  const client = await seasonsClient();

  await assert.rejects(
    client.query(`INSERT INTO public.person_status_history (circle_code, person_id, status) VALUES ('MNBL', 1, 'active')`),
    /foreign key/
  );
  await client.query(`INSERT INTO public.person_status_history (circle_code, person_id, status) VALUES ('INBL', 1, 'active')`);

  await client.query(`DELETE FROM public.people WHERE id = 1`);

  assert.equal(await scalar(client, 'SELECT COUNT(*)::INT FROM public.person_status_history WHERE person_id = 1'), 0);
});

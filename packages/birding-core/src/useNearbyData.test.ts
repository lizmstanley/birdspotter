import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EbirdKeyRejectedError } from './errors.ts';
import { fetchCloserLook } from './useNearbyData.ts';

const SIGHTING = {
  speciesCode: 'whtspa',
  comName: 'White-throated Sparrow',
  sciName: 'Zonotrichia albicollis',
  locId: 'L2',
  locName: 'Back yard',
  obsDt: '2026-11-25 08:00',
  lat: 44.95,
  lng: -93.25,
  subId: 'S2',
};
const LOOK = { query: { center: [-93.25, 44.95] as const, radiusMiles: 2 }, isInside: () => true };

test('a closer look keeps the lists that loaded when one place fails', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url: string) =>
    url.includes('/obs/L1/') ? new Response('busy', { status: 503 }) : Response.json([SIGHTING])
  );

  const lists = await fetchCloserLook('key', LOOK, ['L1', 'L2'], 7, 60_000);

  assert.deepEqual(
    lists.map((list) => list.items),
    [[SIGHTING], [SIGHTING]]
  );
});

test('a closer look fails on a rejected key, so the key problem shows', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url: string) =>
    url.includes('/obs/L1/') ? new Response('Forbidden', { status: 403 }) : Response.json([SIGHTING])
  );

  await assert.rejects(fetchCloserLook('key', LOOK, ['L1'], 7, 60_000), EbirdKeyRejectedError);
});

test('with no closer look, nothing is fetched', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => Response.json([]));

  assert.deepEqual(await fetchCloserLook('key', null, ['L1'], 7, 60_000), []);
  assert.equal(fetchMock.mock.callCount(), 0);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EbirdKeyRejectedError } from './errors.ts';
import { MemoryLocalStorage } from './testing/memoryLocalStorage.ts';
import { fetchCloserLook, fetchSightings } from './useNearbyData.ts';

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

  const lists = await fetchCloserLook('key', LOOK, ['L1', 'L2'], 7, 60_000, null);

  assert.deepEqual(
    lists.map((list) => list.items),
    [[SIGHTING], [SIGHTING]]
  );
});

test('a closer look fails on a rejected key, so the key problem shows', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url: string) =>
    url.includes('/obs/L1/') ? new Response('Forbidden', { status: 403 }) : Response.json([SIGHTING])
  );

  await assert.rejects(fetchCloserLook('key', LOOK, ['L1'], 7, 60_000, null), EbirdKeyRejectedError);
});

test('with no closer look, nothing is fetched', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => Response.json([]));

  assert.deepEqual(await fetchCloserLook('key', null, ['L1'], 7, 60_000, null), []);
  assert.equal(fetchMock.mock.callCount(), 0);
});

test('a refresh asks eBird again for every sightings list even when each saved copy is fresh', async (t) => {
  const realStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { value: new MemoryLocalStorage(), configurable: true });
  t.after(() => {
    if (realStorage) Object.defineProperty(globalThis, 'localStorage', realStorage);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  });
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => Response.json([SIGHTING]));
  const askedUrls = (): string[] => fetchMock.mock.calls.map((call) => String(call.arguments[0])).sort();
  const hourMs = 60 * 60 * 1000;
  await fetchSightings('key', LOOK.query, 7, LOOK, ['L2'], hourMs, null);
  const firstUrls = askedUrls();
  fetchMock.mock.resetCalls();

  await fetchSightings('key', LOOK.query, 7, LOOK, ['L2'], hourMs, null);
  assert.equal(fetchMock.mock.callCount(), 0);

  await fetchSightings('key', LOOK.query, 7, LOOK, ['L2'], 0, null);
  assert.equal(firstUrls.length, 4);
  assert.deepEqual(askedUrls(), firstUrls);
});

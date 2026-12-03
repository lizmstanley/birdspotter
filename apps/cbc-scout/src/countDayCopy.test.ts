import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { CIRCLES_WORKER_URL } from '@birdspotter/birding-core/audubonCircleList.ts';
import { MemoryLocalStorage } from '@birdspotter/birding-core/testing/memoryLocalStorage.ts';
import {
  countDayNearbyData,
  CountDayCopyError,
  fetchCountDayCopy,
  parseCountDayCopy,
  readAgainAt,
} from './countDayCopy.ts';

const SIGHTING = {
  speciesCode: 'whtspa',
  comName: 'White-throated Sparrow',
  sciName: 'Zonotrichia albicollis',
  locId: 'L2',
  locName: 'Back yard',
  obsDt: '2026-12-02 08:00',
  lat: 44.95,
  lng: -93.25,
  subId: 'S2',
};
const NOTABLE = { ...SIGHTING, speciesCode: 'harspa', comName: "Harris's Sparrow", sciName: 'Zonotrichia querula' };
const HOTSPOT = { locId: 'L1', locName: 'Hyland Lake', lat: 44.83, lng: -93.37 };
const FETCHED_AT = '2026-12-02T13:05:00.000Z';
const BODY = { fetchedAt: FETCHED_AT, hotspots: [HOTSPOT], sightings: [SIGHTING], notableSightings: [NOTABLE] };

function useMemoryStorage(t: TestContext): void {
  const realStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { value: new MemoryLocalStorage(), configurable: true });
  t.after(() => {
    if (realStorage) Object.defineProperty(globalThis, 'localStorage', realStorage);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  });
}

test('a copy from the service is read with its time and lists', async (t) => {
  useMemoryStorage(t);
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => Response.json(BODY));

  const phoneCopy = await fetchCountDayCopy('MN BL');

  assert.equal(String(fetchMock.mock.calls[0]?.arguments[0]), `${CIRCLES_WORKER_URL}/ebird/MN%20BL`);
  assert.deepEqual(phoneCopy?.copy, {
    fetchedAt: Date.parse(FETCHED_AT),
    hotspots: [HOTSPOT],
    sightings: [SIGHTING],
    notableSightings: [NOTABLE],
  });
});

test('a copy saved on the phone is used without asking the service again', async (t) => {
  useMemoryStorage(t);
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => Response.json(BODY));
  // A minute ago, kept within today so the saved copy stays under today's date.
  const savedAt = Math.max(Date.now() - 60_000, new Date().setHours(0, 0, 0, 0));
  const clock = t.mock.method(Date, 'now', () => savedAt);
  await fetchCountDayCopy('MNBL');
  clock.mock.restore();

  const second = await fetchCountDayCopy('MNBL');

  assert.equal(fetchMock.mock.callCount(), 1);
  assert.equal(second?.copy.fetchedAt, Date.parse(FETCHED_AT));
  assert.equal(second?.savedAt, savedAt);
});

const HOUR_MS = 60 * 60 * 1000;

test('a copy is read again 6 hours after the phone saved it', () => {
  const savedAt = new Date(2026, 11, 2, 8, 30).getTime();

  assert.equal(readAgainAt(savedAt, savedAt + HOUR_MS), savedAt + 6 * HOUR_MS);
});

test('a copy saved late in the evening is read again at midnight', () => {
  const savedAt = new Date(2026, 11, 2, 21, 0).getTime();

  assert.equal(readAgainAt(savedAt, savedAt), new Date(2026, 11, 3).getTime());
});

test('with no copy today, the service is asked again at midnight', () => {
  const readAt = new Date(2026, 11, 1, 19, 0).getTime();

  assert.equal(readAgainAt(null, readAt), new Date(2026, 11, 2).getTime());
});

test('no copy for this circle today reads as none, and nothing is saved', async (t) => {
  useMemoryStorage(t);
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 404 }));

  assert.equal(await fetchCountDayCopy('MNBL'), null);
  assert.equal(await fetchCountDayCopy('MNBL'), null);
  assert.equal(fetchMock.mock.callCount(), 2);
});

test('a failing service is a copy error with its status', async (t) => {
  useMemoryStorage(t);
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 502 }));

  await assert.rejects(fetchCountDayCopy('MNBL'), (err) => err instanceof CountDayCopyError && err.status === 502);
});

test('no signal is a copy error with no status', async (t) => {
  useMemoryStorage(t);
  t.mock.method(globalThis, 'fetch', async () => {
    throw new TypeError('Failed to fetch');
  });

  await assert.rejects(fetchCountDayCopy('MNBL'), (err) => err instanceof CountDayCopyError && err.status === null);
});

test('a body in another shape is a copy error and is not saved', async (t) => {
  useMemoryStorage(t);
  const fetchMock = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ ...BODY, sightings: [{ ...SIGHTING, lat: 'north' }] })
  );

  await assert.rejects(fetchCountDayCopy('MNBL'), CountDayCopyError);
  await assert.rejects(fetchCountDayCopy('MNBL'), CountDayCopyError);
  assert.equal(fetchMock.mock.callCount(), 2);
});

test('a copy with an unreadable time or a missing list is not a copy', () => {
  assert.equal(parseCountDayCopy({ ...BODY, fetchedAt: 'today' }), null);
  assert.equal(parseCountDayCopy({ ...BODY, notableSightings: undefined }), null);
  assert.equal(parseCountDayCopy({ ...BODY, hotspots: [{ locId: 'L1' }] }), null);
});

test('the copy fills the lists, with no refresh and no places of one species', () => {
  const copy = parseCountDayCopy(BODY);
  assert.ok(copy);

  const data = countDayNearbyData(copy);

  assert.deepEqual(
    [data.regular, data.notable, data.hotspots, data.isLoading],
    [[SIGHTING], [NOTABLE], [HOTSPOT], false]
  );
  assert.equal(data.sightingsFetchedAt, Date.parse(FETCHED_AT));
  assert.equal(data.refreshSightings, null);
  assert.equal(data.fetchSpeciesPlaces, null);
});

test('while the copy loads, the lists are empty and loading', () => {
  const data = countDayNearbyData(null);

  assert.deepEqual([data.regular.length, data.hotspots.length, data.isLoading], [0, 0, true]);
});

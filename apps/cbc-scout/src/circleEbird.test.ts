import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { CBC_DATA_URL } from '@birdspotter/birding-core/audubonCircleList.ts';
import { MemoryLocalStorage } from '@birdspotter/birding-core/testing/memoryLocalStorage.ts';
import {
  circleEbirdNearbyData,
  CircleEbirdError,
  fetchCircleEbird,
  parseCircleEbird,
  readAgainAt,
  type SavedCircleEbird,
} from './circleEbird.ts';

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
const NOTABLE = {
  ...SIGHTING,
  speciesCode: 'harspa',
  comName: "Harris's Sparrow",
  sciName: 'Zonotrichia querula',
};
const HOTSPOT = {
  locId: 'L1',
  locName: 'Hyland Lake',
  lat: 44.83,
  lng: -93.37,
};
const FETCHED_AT = '2026-12-02T13:05:00.000Z';
const BODY = {
  fetchedAt: FETCHED_AT,
  hotspots: [HOTSPOT],
  sightings: [SIGHTING],
  notableSightings: [NOTABLE],
};

function useMemoryStorage(t: TestContext): void {
  const realStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    value: new MemoryLocalStorage(),
    configurable: true,
  });
  t.after(() => {
    if (realStorage) Object.defineProperty(globalThis, 'localStorage', realStorage);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  });
}

test("the server's lists are read with their time", async (t) => {
  useMemoryStorage(t);
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => Response.json(BODY));

  const saved = await fetchCircleEbird('MN BL', null);

  assert.equal(String(fetchMock.mock.calls[0]?.arguments[0]), `${CBC_DATA_URL}/ebird/MN%20BL`);
  assert.deepEqual(saved?.lists, {
    fetchedAt: Date.parse(FETCHED_AT),
    hotspots: [HOTSPOT],
    sightings: [SIGHTING],
    notableSightings: [NOTABLE],
  });
});

test('lists saved on the phone are used without asking the server again', async (t) => {
  useMemoryStorage(t);
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => Response.json(BODY));
  // A minute ago, kept within today so the saved lists stay under today's date.
  const savedAt = Math.max(Date.now() - 60_000, new Date().setHours(0, 0, 0, 0));
  const clock = t.mock.method(Date, 'now', () => savedAt);
  await fetchCircleEbird('MNBL', null);
  clock.mock.restore();

  const second = await fetchCircleEbird('MNBL', null);

  assert.equal(fetchMock.mock.callCount(), 1);
  assert.equal(second?.lists.fetchedAt, Date.parse(FETCHED_AT));
  assert.equal(second?.savedAt, savedAt);
});

const HOUR_MS = 60 * 60 * 1000;
const LISTS = {
  fetchedAt: Date.parse(FETCHED_AT),
  hotspots: [HOTSPOT],
  sightings: [SIGHTING],
  notableSightings: [NOTABLE],
};

function savedLists(savedAt: number, isNoSignalCopy = false): SavedCircleEbird {
  return { lists: LISTS, savedAt, isNoSignalCopy };
}

function failFetch(t: TestContext): void {
  t.mock.method(globalThis, 'fetch', async () => {
    throw new TypeError('Failed to fetch');
  });
}

test('with no signal on the hold date, lists saved that day stand in at any age', async (t) => {
  useMemoryStorage(t);
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 11, 19, 7, 0) });
  const okFetch = t.mock.method(globalThis, 'fetch', async () => Response.json(BODY));
  await fetchCircleEbird('MNBL', '2026-12-19');
  // A later save drops expired copies, except today's on the hold date.
  t.mock.timers.setTime(new Date(2026, 11, 19, 14, 0).getTime());
  await fetchCircleEbird('MNMS', '2026-12-19');
  okFetch.mock.restore();
  failFetch(t);
  t.mock.timers.setTime(new Date(2026, 11, 19, 23, 59).getTime());

  const held = await fetchCircleEbird('MNBL', '2026-12-19');

  assert.deepEqual(held, savedLists(new Date(2026, 11, 19, 7, 0).getTime(), true));
});

test('with no signal and no hold date, lists past 6 hours do not stand in', async (t) => {
  useMemoryStorage(t);
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 11, 18, 7, 0) });
  const okFetch = t.mock.method(globalThis, 'fetch', async () => Response.json(BODY));
  await fetchCircleEbird('MNBL', null);
  okFetch.mock.restore();
  failFetch(t);
  t.mock.timers.setTime(new Date(2026, 11, 18, 13, 0).getTime());

  await assert.rejects(fetchCircleEbird('MNBL', null), CircleEbirdError);
});

test('lists held with no signal on the hold date are read again at midnight', () => {
  const savedAt = new Date(2026, 11, 19, 7, 0).getTime();

  assert.equal(
    readAgainAt(savedLists(savedAt, true), savedAt + 8 * HOUR_MS, '2026-12-19'),
    new Date(2026, 11, 20).getTime()
  );
});

test('lists from the evening before, held with no signal, are read again 6 hours after saving', () => {
  const savedAt = new Date(2026, 11, 18, 22, 0).getTime();

  assert.equal(readAgainAt(savedLists(savedAt, true), savedAt + HOUR_MS, '2026-12-19'), savedAt + 6 * HOUR_MS);
});

test('lists are read again 6 hours after the phone saved them', () => {
  const savedAt = new Date(2026, 11, 2, 8, 30).getTime();

  assert.equal(readAgainAt(savedLists(savedAt), savedAt + HOUR_MS, null), savedAt + 6 * HOUR_MS);
});

test('lists saved late in the evening are read again at midnight', () => {
  const savedAt = new Date(2026, 11, 2, 21, 0).getTime();

  assert.equal(readAgainAt(savedLists(savedAt), savedAt, null), new Date(2026, 11, 3).getTime());
});

test('with no lists, the server is asked again at midnight', () => {
  const readAt = new Date(2026, 11, 1, 19, 0).getTime();

  assert.equal(readAgainAt(null, readAt, null), new Date(2026, 11, 2).getTime());
});

test('a circle the server does not serve reads as none, and nothing is saved', async (t) => {
  useMemoryStorage(t);
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 404 }));

  assert.equal(await fetchCircleEbird('MNBL', null), null);
  assert.equal(await fetchCircleEbird('MNBL', null), null);
  assert.equal(fetchMock.mock.callCount(), 2);
});

test('a failing server is a circle eBird error with its status', async (t) => {
  useMemoryStorage(t);
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 502 }));

  await assert.rejects(fetchCircleEbird('MNBL', null), (err) => err instanceof CircleEbirdError && err.status === 502);
});

test('no signal is a circle eBird error with no status', async (t) => {
  useMemoryStorage(t);
  t.mock.method(globalThis, 'fetch', async () => {
    throw new TypeError('Failed to fetch');
  });

  await assert.rejects(fetchCircleEbird('MNBL', null), (err) => err instanceof CircleEbirdError && err.status === null);
});

test('a body in another shape is a circle eBird error and is not saved', async (t) => {
  useMemoryStorage(t);
  const fetchMock = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ ...BODY, sightings: [{ ...SIGHTING, lat: 'north' }] })
  );

  await assert.rejects(fetchCircleEbird('MNBL', null), CircleEbirdError);
  await assert.rejects(fetchCircleEbird('MNBL', null), CircleEbirdError);
  assert.equal(fetchMock.mock.callCount(), 2);
});

test('a body with an unreadable time or a missing list is not read as lists', () => {
  assert.equal(parseCircleEbird({ ...BODY, fetchedAt: 'today' }), null);
  assert.equal(parseCircleEbird({ ...BODY, notableSightings: undefined }), null);
  assert.equal(parseCircleEbird({ ...BODY, hotspots: [{ locId: 'L1' }] }), null);
});

test("the circle's lists fill the panels, with no refresh and no places of one species", () => {
  const lists = parseCircleEbird(BODY);
  assert.ok(lists);

  const data = circleEbirdNearbyData(lists);

  assert.deepEqual(
    [data.regular, data.notable, data.hotspots, data.isLoading],
    [[SIGHTING], [NOTABLE], [HOTSPOT], false]
  );
  assert.equal(data.sightingsFetchedAt, Date.parse(FETCHED_AT));
  assert.equal(data.refreshSightings, null);
  assert.equal(data.fetchSpeciesPlaces, null);
});

test('while the lists load, the panels are empty and loading', () => {
  const data = circleEbirdNearbyData(null);

  assert.deepEqual([data.regular.length, data.hotspots.length, data.isLoading], [0, 0, true]);
});

import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { InatBusyError, InatRequestError, InatUnreachableError, UnexpectedResponseError } from './errors.ts';
import {
  fetchInatSightings,
  inatCreditText,
  inatReportText,
  inatSightingsUrl,
  licenseText,
  pauseMs,
  sightingFromObservation,
} from './inaturalist.ts';
import { MemoryLocalStorage } from './testing/memoryLocalStorage.ts';

const RADIUS_MILES = 7.5;
const SIX_HOURS_MS = 6 * 60 * 60 * 1000;

const OBSERVATION = {
  id: 101,
  observed_on: '2026-12-14',
  time_observed_at: '2026-12-14T09:30:00-06:00',
  geojson: { type: 'Point', coordinates: [-93.25, 44.95] },
  place_guess: 'Lake Nokomis, Minneapolis, MN',
  obscured: false,
  geoprivacy: null,
  taxon_geoprivacy: 'open',
  public_positional_accuracy: 12,
  license_code: 'cc-by-nc',
  user: { login: 'made_up_birder' },
  taxon: { name: 'Poecile atricapillus', rank: 'species', preferred_common_name: 'Black-capped Chickadee' },
};

let storage: MemoryLocalStorage;
const realStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');

beforeEach(() => {
  storage = new MemoryLocalStorage();
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
});

afterEach(() => {
  if (realStorage) Object.defineProperty(globalThis, 'localStorage', realStorage);
  else Reflect.deleteProperty(globalThis, 'localStorage');
});

function page(results: readonly unknown[], totalResults = results.length) {
  return async () => Response.json({ total_results: totalResults, page: 1, per_page: 200, results });
}

test('the search asks for open research-grade birds in the circle, in km, newest first, from the days back', () => {
  const url = new URL(inatSightingsUrl(44.95, -93.25, RADIUS_MILES, 7, new Date(2026, 11, 15, 8)));

  assert.equal(url.origin + url.pathname, 'https://api.inaturalist.org/v1/observations');
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    iconic_taxa: 'Aves',
    quality_grade: 'research',
    geoprivacy: 'open',
    taxon_geoprivacy: 'open',
    lat: '44.95',
    lng: '-93.25',
    radius: '12.07',
    d1: '2026-12-08',
    per_page: '200',
    order_by: 'observed_on',
  });
});

test('an observation becomes a sighting with its local time, place, observer, and license', () => {
  const sighting = sightingFromObservation(OBSERVATION);
  const at = new Date('2026-12-14T09:30:00-06:00');
  const pad = (value: number) => String(value).padStart(2, '0');
  const localTime = `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())} ${pad(at.getHours())}:${pad(at.getMinutes())}`;

  assert.deepEqual(sighting, {
    id: 101,
    sciName: 'Poecile atricapillus',
    comName: 'Black-capped Chickadee',
    locName: 'Lake Nokomis, Minneapolis, MN',
    obsDt: localTime,
    observer: 'made_up_birder',
    licenseCode: 'cc-by-nc',
    lat: 44.95,
    lng: -93.25,
  });
});

test('a subspecies counts as its species, and an observation with no time keeps its date', () => {
  const sighting = sightingFromObservation({
    ...OBSERVATION,
    time_observed_at: null,
    taxon: { name: 'Junco hyemalis hyemalis', rank: 'subspecies', preferred_common_name: 'Slate-colored Junco' },
  });

  assert.deepEqual([sighting?.sciName, sighting?.comName, sighting?.obsDt], [
    'Junco hyemalis',
    'Slate-colored Junco',
    '2026-12-14',
  ]);
});

test('a taxon with no common name shows its scientific name, and no place or license reads as empty and none', () => {
  const sighting = sightingFromObservation({
    ...OBSERVATION,
    place_guess: null,
    license_code: null,
    taxon: { name: 'Poecile atricapillus', rank: 'species' },
  });

  assert.deepEqual([sighting?.comName, sighting?.locName, sighting?.licenseCode], ['Poecile atricapillus', '', null]);
});

const LEFT_OUT: readonly (readonly [string, Record<string, unknown>])[] = [
  ['an obscured location', { obscured: true }],
  ['an observer-hidden location', { geoprivacy: 'obscured' }],
  ['a taxon-hidden location', { taxon_geoprivacy: 'private' }],
  ['a location over 1 km coarse', { public_positional_accuracy: 1001 }],
  ['a genus', { taxon: { name: 'Poecile', rank: 'genus' } }],
  ['a hybrid', { taxon: { name: 'Anas platyrhynchos × rubripes', rank: 'hybrid' } }],
  ['no observer login', { user: { login: '' } }],
  ['no position', { geojson: null }],
  ['no readable date', { time_observed_at: null, observed_on: 'yesterday' }],
];

for (const [what, change] of LEFT_OUT) {
  test(`an observation with ${what} is left out`, () => {
    assert.equal(sightingFromObservation({ ...OBSERVATION, ...change }), null);
  });
}

test('a variety, such as a feral pigeon, counts as its species', () => {
  const sighting = sightingFromObservation({
    ...OBSERVATION,
    taxon: { name: 'Columba livia domestica', rank: 'variety', preferred_common_name: 'Feral Pigeon' },
  });

  assert.equal(sighting?.sciName, 'Columba livia');
});

test('a location exactly 1 km coarse, or with no accuracy given, is kept', () => {
  assert.notEqual(sightingFromObservation({ ...OBSERVATION, public_positional_accuracy: 1000 }), null);
  assert.notEqual(sightingFromObservation({ ...OBSERVATION, public_positional_accuracy: null }), null);
});

test('licenses read as people write them, and none as all rights reserved', () => {
  assert.deepEqual(
    ['cc-by-nc', 'cc0', 'cc-by-nc-sa', null].map(licenseText),
    ['CC BY-NC', 'CC0', 'CC BY-NC-SA', 'all rights reserved']
  );
  assert.equal(inatCreditText({ observer: 'made_up_birder', licenseCode: 'cc-by' }), 'by made_up_birder, CC BY');
});

test('the report line leaves out a place the observer did not name', () => {
  const now = new Date(2026, 11, 15, 12);
  assert.equal(inatReportText({ locName: 'Lake Nokomis', obsDt: '2026-12-14' }, now), 'Lake Nokomis, yesterday');
  assert.equal(inatReportText({ locName: '', obsDt: '2026-12-14' }, now), 'yesterday');
});

test('a fetch keeps the sightings it can show, says when more matched than one page, and saves a copy', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', page([OBSERVATION, { ...OBSERVATION, id: 102, obscured: true }], 250));

  const first = await fetchInatSightings(44.95, -93.25, RADIUS_MILES, 7, SIX_HOURS_MS, null);
  const second = await fetchInatSightings(44.95, -93.25, RADIUS_MILES, 7, SIX_HOURS_MS, null);

  assert.deepEqual(first.sightings.map((sighting) => sighting.id), [101]);
  assert.equal(first.isCut, true);
  assert.deepEqual(second.sightings, first.sightings);
  assert.equal(second.isCut, true);
  assert.equal(fetchMock.mock.callCount(), 1);
});

test('a refresh with no saved-copy age asks iNaturalist again', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', page([OBSERVATION]));

  await fetchInatSightings(44.95, -93.25, RADIUS_MILES, 7, SIX_HOURS_MS, null);
  await fetchInatSightings(44.95, -93.25, RADIUS_MILES, 7, 0, null);

  assert.equal(fetchMock.mock.callCount(), 2);
});

test('too many requests starts a pause every later fetch waits out without asking iNaturalist', async (t) => {
  const fetchMock = t.mock.method(
    globalThis,
    'fetch',
    async () => new Response('slow down', { status: 429, headers: { 'Retry-After': '120' } })
  );
  const before = Date.now();

  await assert.rejects(
    fetchInatSightings(44.95, -93.25, RADIUS_MILES, 7, SIX_HOURS_MS, null),
    (err) => err instanceof InatBusyError && err.retryAt >= before + 120_000
  );
  await assert.rejects(fetchInatSightings(45, -93, RADIUS_MILES, 7, SIX_HOURS_MS, null), InatBusyError);
  assert.equal(fetchMock.mock.callCount(), 1);
});

test('during a pause, a saved copy older than the refresh interval still shows', async (t) => {
  t.mock.method(globalThis, 'fetch', page([OBSERVATION]));
  await fetchInatSightings(44.95, -93.25, RADIUS_MILES, 7, SIX_HOURS_MS, null);
  t.mock.method(globalThis, 'fetch', async () => new Response('slow down', { status: 429 }));

  const shown = await fetchInatSightings(44.95, -93.25, RADIUS_MILES, 7, 0, null);

  assert.deepEqual(shown.sightings.map((sighting) => sighting.id), [101]);
  assert.equal(shown.isNoSignalCopy, false);
});

test('a pause with no Retry-After lasts a minute, and one in seconds lasts that long', () => {
  assert.deepEqual([pauseMs(null), pauseMs(''), pauseMs('soon'), pauseMs('30')], [60_000, 60_000, 60_000, 30_000]);
});

test('with no signal a saved copy shows as a no-signal copy, and with none the fetch fails as unreachable', async (t) => {
  t.mock.method(globalThis, 'fetch', page([OBSERVATION]));
  await fetchInatSightings(44.95, -93.25, RADIUS_MILES, 7, SIX_HOURS_MS, null);
  t.mock.method(globalThis, 'fetch', async () => {
    throw new TypeError('Failed to fetch');
  });

  const held = await fetchInatSightings(44.95, -93.25, RADIUS_MILES, 7, 0, null);

  assert.equal(held.isNoSignalCopy, true);
  await assert.rejects(fetchInatSightings(45, -93, RADIUS_MILES, 7, 0, null), InatUnreachableError);
});

test('an error status fails with that status, and an odd answer fails as unexpected', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('down', { status: 503 }));
  await assert.rejects(
    fetchInatSightings(44.95, -93.25, RADIUS_MILES, 7, SIX_HOURS_MS, null),
    (err) => err instanceof InatRequestError && err.status === 503
  );

  t.mock.method(globalThis, 'fetch', async () => Response.json([OBSERVATION]));
  await assert.rejects(fetchInatSightings(44.95, -93.25, RADIUS_MILES, 7, SIX_HOURS_MS, null), UnexpectedResponseError);
});

test('during a pause on the hold date, a copy over 6 hours old does not stand in, so it is not fetched again at once', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 11, 15, 8).getTime() });
  t.mock.method(globalThis, 'fetch', page([OBSERVATION]));
  await fetchInatSightings(44.95, -93.25, RADIUS_MILES, 7, SIX_HOURS_MS, '2026-12-15');
  t.mock.timers.setTime(new Date(2026, 11, 15, 15).getTime());
  t.mock.method(globalThis, 'fetch', async () => new Response('slow down', { status: 429 }));

  await assert.rejects(fetchInatSightings(44.95, -93.25, RADIUS_MILES, 7, SIX_HOURS_MS, '2026-12-15'), InatBusyError);
});

test('with no signal after midnight, the copy saved late the evening before still stands in', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 11, 14, 23, 50).getTime() });
  t.mock.method(globalThis, 'fetch', page([OBSERVATION]));
  await fetchInatSightings(44.95, -93.25, RADIUS_MILES, 7, SIX_HOURS_MS, null);
  t.mock.timers.setTime(new Date(2026, 11, 15, 0, 10).getTime());
  t.mock.method(globalThis, 'fetch', async () => {
    throw new TypeError('Failed to fetch');
  });

  const held = await fetchInatSightings(44.95, -93.25, RADIUS_MILES, 7, SIX_HOURS_MS, null);

  assert.deepEqual([held.isNoSignalCopy, held.sightings.map((sighting) => sighting.id)], [true, [101]]);
});

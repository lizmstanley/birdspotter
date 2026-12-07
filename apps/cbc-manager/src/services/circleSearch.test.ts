import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { searchCircles, withCirclePageDetails, type PlaceResult } from './circleSearch.ts';
import { CBC_DATA_URL } from '@birdspotter/birding-core/audubonCircleList.ts';
import { AudubonCircleListError, UnexpectedResponseError } from '@birdspotter/birding-core/errors.ts';
import { FETCH_TIMEOUT_MS } from '@birdspotter/birding-core/http.ts';

const BLOOMINGTON = {
  abbreviation: 'MNBL',
  circleName: 'Bloomington',
  stateProvinceId: 'MN',
  position: { latitude: 44.83, longitude: -93.3 },
  countDate: null,
};
const NOMINATIM_PLACE = {
  display_name: 'Isabella, Lake County, Minnesota, United States',
  lat: '47.6186',
  lon: '-91.3564',
  address: { village: 'Isabella', state: 'Minnesota' },
};

interface FakeServices {
  readonly circles?: () => Response | Promise<Response>;
  readonly nominatim?: () => Response;
}

/** Serves the circle list from the CBC data server and Nominatim; returns the host of each request. */
function mockServices(t: TestContext, services: FakeServices): string[] {
  const hosts: string[] = [];
  t.mock.method(globalThis, 'fetch', async (input: string) => {
    const url = new URL(input);
    hosts.push(url.hostname);
    if (input === `${CBC_DATA_URL}/circles`) return services.circles ? services.circles() : Response.json([BLOOMINGTON]);
    if (url.hostname === 'nominatim.openstreetmap.org') {
      return services.nominatim ? services.nominatim() : Response.json([]);
    }
    throw new Error(`unexpected request ${input}`);
  });
  return hosts;
}

test('Audubon circles are shown without a place search', async (t) => {
  const hosts = mockServices(t, {
    nominatim: () => Response.json([NOMINATIM_PLACE]),
  });

  const results = await searchCircles('MNBL');

  assert.deepEqual(
    results.map((r) => [r.code, r.source]),
    [['MNBL', 'audubon']]
  );
  assert.ok(!hosts.includes('nominatim.openstreetmap.org'));
});

test('the search falls back to place names when no Audubon circle matches', async (t) => {
  mockServices(t, { nominatim: () => Response.json([NOMINATIM_PLACE]) });

  const results = await searchCircles('Isabella');

  assert.deepEqual(
    results.map((r) => [r.code, r.source, r.lat, r.lng]),
    [['MIISA', 'osm', 47.6186, -91.3564]]
  );
});

for (const [why, circles] of [
  ['answers with an error status', () => new Response('busy', { status: 503 })],
  ['cannot be reached', () => Promise.reject(new TypeError('fetch failed'))],
] as const) {
  test(`the search reports the circle list instead of showing places when the data server ${why}`, async (t) => {
    const hosts = mockServices(t, { circles, nominatim: () => Response.json([NOMINATIM_PLACE]) });

    await assert.rejects(searchCircles('Isabella'), AudubonCircleListError);
    assert.ok(!hosts.includes('nominatim.openstreetmap.org'));
  });
}

test('search text shorter than two letters looks up no places', async (t) => {
  const hosts = mockServices(t, { nominatim: () => Response.json([NOMINATIM_PLACE]) });

  assert.deepEqual(await searchCircles(' I '), []);
  assert.deepEqual(hosts, []);
});

test('a place search that answers with an error status shows no places', async (t) => {
  const hosts = mockServices(t, { nominatim: () => new Response('busy', { status: 503 }) });

  assert.deepEqual(await searchCircles('Isabella'), []);
  assert.ok(hosts.includes('nominatim.openstreetmap.org'));
});

test('a place list in an unexpected shape is reported instead of shown', async (t) => {
  mockServices(t, { nominatim: () => Response.json([{ ...NOMINATIM_PLACE, lat: 'north' }]) });

  await assert.rejects(
    searchCircles('Isabella'),
    (err) => err instanceof UnexpectedResponseError && err.source === 'nominatim'
  );
});

test('the place search uses the shared fetch timeout', async (t) => {
  const hosts = mockServices(t, { nominatim: () => Response.json([NOMINATIM_PLACE]) });
  const timeout = t.mock.method(AbortSignal, 'timeout');

  await searchCircles('Isabella');

  assert.ok(hosts.includes('nominatim.openstreetmap.org'));
  assert.equal(timeout.mock.callCount(), hosts.length, 'every request sets a timeout');
  assert.ok(timeout.mock.calls.every((call) => call.arguments[0] === FETCH_TIMEOUT_MS));
});

test('a place gets no circle page details', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => new Response('', { status: 500 }));
  const place: PlaceResult = {
    code: 'MIISA',
    name: 'Isabella, Lake County',
    state: 'Minnesota',
    lat: 47.6186,
    lng: -91.3564,
    source: 'osm',
    joinUrl: 'https://cbc.audubon.org/en/join',
  };

  assert.equal(await withCirclePageDetails(place), place);
  assert.equal(fetchMock.mock.callCount(), 0);
});

import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { searchCircles, withCirclePageDetails, type PlaceResult } from './circleSearch.ts';
import { UnexpectedResponseError } from '@birdspotter/birding-core/errors.ts';
import { FETCH_TIMEOUT_MS } from '@birdspotter/birding-core/http.ts';

const LAYER = 'https://services.example/arcgis/rest/services/CBC/FeatureServer';
const BLOOMINGTON = { Abbrev: 'MNBL', Name: 'Bloomington', Latitude: 44.83, Longitude: -93.3 };
const NOMINATIM_PLACE = {
  display_name: 'Isabella, Lake County, Minnesota, United States',
  lat: '47.6186',
  lon: '-91.3564',
  address: { village: 'Isabella', state: 'Minnesota' },
};

interface FakeServices {
  readonly query?: () => Response | Promise<Response>;
  readonly nominatim?: () => Response;
}

/** Serves ArcGIS discovery, the layer query, and Nominatim; returns the host of each request. */
function mockServices(t: TestContext, services: FakeServices): string[] {
  const hosts: string[] = [];
  t.mock.method(globalThis, 'fetch', async (input: string) => {
    const url = new URL(input, 'http://localhost');
    hosts.push(url.hostname);
    if (url.hostname === 'www.arcgis.com') {
      return Response.json({ results: [{ url: LAYER, owner: 'gis_audubon' }] });
    }
    if (url.pathname.endsWith('/FeatureServer/0')) {
      return Response.json({ fields: ['Abbrev', 'Name', 'Latitude', 'Longitude'].map((name) => ({ name })) });
    }
    if (url.pathname.endsWith('/FeatureServer/0/query')) {
      return services.query ? services.query() : Response.json({ features: [] });
    }
    if (url.hostname === 'nominatim.openstreetmap.org') {
      return services.nominatim ? services.nominatim() : Response.json([]);
    }
    throw new Error(`unexpected request ${input}`);
  });
  return hosts;
}

test('Audubon circles are shown without a place search', async (t) => {
  const hosts = mockServices(t, {
    query: () => Response.json({ features: [{ attributes: BLOOMINGTON }] }),
    nominatim: () => Response.json([NOMINATIM_PLACE]),
  });

  const results = await searchCircles('MNBL');

  assert.deepEqual(
    results.map((r) => [r.code, r.source]),
    [['MNBL', 'audubon']]
  );
  assert.ok(!hosts.includes('nominatim.openstreetmap.org'));
});

for (const [why, query] of [
  ['has no match', () => Response.json({ features: [] })],
  ['answers with an error status', () => new Response('busy', { status: 503 })],
  ['cannot be reached', () => Promise.reject(new TypeError('fetch failed'))],
] as const) {
  test(`the search falls back to place names when the circle layer ${why}`, async (t) => {
    mockServices(t, { query, nominatim: () => Response.json([NOMINATIM_PLACE]) });

    const results = await searchCircles('Isabella');

    assert.deepEqual(
      results.map((r) => [r.code, r.source, r.lat, r.lng]),
      [['MIISA', 'osm', 47.6186, -91.3564]]
    );
  });
}

test('search text shorter than two letters looks up no places', async (t) => {
  const hosts = mockServices(t, { nominatim: () => Response.json([NOMINATIM_PLACE]) });

  assert.deepEqual(await searchCircles(' I '), []);
  assert.deepEqual(hosts, []);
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

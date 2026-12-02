import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { findAudubonCirclesNear, searchAudubonCircles, withAudubonPageDetails, type AudubonCircleResult } from './audubonCircles.ts';
import { FETCH_TIMEOUT_MS } from './http.ts';

const LAYER = 'https://services.example/arcgis/rest/services/CBC/FeatureServer';
const BLOOMINGTON = { Abbrev: 'MNBL', Name: 'Bloomington', Latitude: 44.83, Longitude: -93.3 };

/** Serves ArcGIS discovery, the layer query, and a missing circle page; returns the query parameters the layer received. */
function mockServices(t: TestContext, query?: () => Response | Promise<Response>): URLSearchParams[] {
  const queries: URLSearchParams[] = [];
  t.mock.method(globalThis, 'fetch', async (input: string) => {
    const url = new URL(input, 'http://localhost');
    if (url.hostname === 'www.arcgis.com') {
      return Response.json({ results: [{ url: LAYER, owner: 'gis_audubon' }] });
    }
    if (url.pathname.endsWith('/FeatureServer/0')) {
      return Response.json({ fields: ['Abbrev', 'Name', 'Latitude', 'Longitude'].map((name) => ({ name })) });
    }
    if (url.pathname.endsWith('/FeatureServer/0/query')) {
      queries.push(url.searchParams);
      return query ? query() : Response.json({ features: [] });
    }
    if (url.pathname.startsWith('/audubon-cbc/')) return new Response('not found', { status: 404 });
    throw new Error(`unexpected request ${input}`);
  });
  return queries;
}

test('LIKE wildcards and quotes in the search match only themselves', async (t) => {
  const queries = mockServices(t);

  await searchAudubonCircles("o'brien 50%_off\\");

  const term = "'%O''BRIEN 50\\%\\_OFF\\\\%' ESCAPE '\\'";
  assert.deepEqual(
    queries.map((q) => q.get('where')),
    [`UPPER(Abbrev) LIKE ${term} OR UPPER(Name) LIKE ${term}`]
  );
});

test('a circle whose center is off the globe is left out of the results', async (t) => {
  mockServices(t, () =>
    Response.json({
      features: [
        { attributes: BLOOMINGTON },
        { attributes: { ...BLOOMINGTON, Abbrev: 'MNBD', Latitude: 144.83 } },
        'not a feature',
      ],
    })
  );

  const results = await searchAudubonCircles('MN');

  assert.deepEqual(
    results.map((r) => [r.code, r.source]),
    [['MNBL', 'audubon']]
  );
});

test('the exact code comes first, then circles by name', async (t) => {
  mockServices(t, () =>
    Response.json({
      features: [
        { attributes: { ...BLOOMINGTON, Abbrev: 'MNBLZ', Name: 'Zumbrota' } },
        { attributes: { ...BLOOMINGTON, Abbrev: 'MNBLX', Name: 'Albert Lea' } },
        { attributes: BLOOMINGTON },
      ],
    })
  );

  const results = await searchAudubonCircles('mnbl');

  assert.deepEqual(
    results.map((r) => r.code),
    ['MNBL', 'MNBLX', 'MNBLZ']
  );
});

for (const [why, query] of [
  ['answers with an error status', () => new Response('busy', { status: 503 })],
  ['answers with a body that is not JSON', () => new Response('<html>maintenance</html>')],
  ['cannot be reached', () => Promise.reject(new TypeError('fetch failed'))],
  ['times out', () => Promise.reject(new DOMException('timed out', 'TimeoutError'))],
] as const) {
  test(`the search finds no circles when the circle layer ${why}`, async (t) => {
    mockServices(t, query);

    assert.deepEqual(await searchAudubonCircles('Isabella'), []);
  });
}

test('an error that is not a request failure is not hidden', async (t) => {
  mockServices(t, () => Promise.reject(new RangeError('bug')));

  await assert.rejects(searchAudubonCircles('Isabella'), RangeError);
});

test('search text shorter than two letters sends no request', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => Response.json({}));

  assert.deepEqual(await searchAudubonCircles(' M '), []);
  assert.equal(fetchMock.mock.callCount(), 0);
});

const NORTHFIELD: [number, number] = [-93.16, 44.46];

test('a nearby search asks the layer for circles within the distance of the point', async (t) => {
  const queries = mockServices(t);

  await findAudubonCirclesNear(NORTHFIELD, 50);

  assert.equal(queries.length, 1);
  const query = queries[0];
  assert.equal(query.get('geometry'), '-93.16,44.46');
  assert.equal(query.get('geometryType'), 'esriGeometryPoint');
  assert.equal(query.get('inSR'), '4326');
  assert.equal(query.get('spatialRel'), 'esriSpatialRelIntersects');
  assert.equal(query.get('distance'), '50');
  assert.equal(query.get('units'), 'esriSRUnit_StatuteMile');
  assert.equal(query.get('returnGeometry'), 'false', 'a layer with center fields sends no outlines');
});

test('nearby circles come nearest first, at most 20', async (t) => {
  const farther = Array.from({ length: 25 }, (_, i) => ({
    attributes: { ...BLOOMINGTON, Abbrev: `MNX${String(i).padStart(2, '0')}`, Latitude: 45 + i / 100 },
  }));
  mockServices(t, () =>
    Response.json({
      features: [
        ...farther,
        { attributes: { ...BLOOMINGTON, Abbrev: 'MNNF', Name: 'Northfield', Latitude: 44.46, Longitude: -93.16 } },
        { attributes: { ...BLOOMINGTON, Abbrev: 'MNFA', Name: 'Faribault', Latitude: 44.29, Longitude: -93.27 } },
      ],
    })
  );

  const results = await findAudubonCirclesNear(NORTHFIELD, 50);

  assert.equal(results.length, 20);
  assert.deepEqual(
    results.slice(0, 3).map((r) => r.code),
    ['MNNF', 'MNFA', 'MNX00']
  );
});

test('a nearby search finds no circles when the circle layer cannot be reached', async (t) => {
  mockServices(t, () => Promise.reject(new TypeError('fetch failed')));

  assert.deepEqual(await findAudubonCirclesNear(NORTHFIELD, 50), []);
});

const AUDUBON_RESULT: AudubonCircleResult = {
  code: 'MNBL',
  name: 'Bloomington',
  state: 'MN',
  lat: 44.83,
  lng: -93.3,
  source: 'audubon',
  joinUrl: 'https://cbc.audubon.org/en/join',
};

for (const [why, fetchPage] of [
  ['answers with an error status', async () => new Response('down', { status: 503 })],
  ['cannot be reached', async () => Promise.reject(new TypeError('fetch failed'))],
] as const) {
  test(`page details are skipped when the Audubon page ${why}`, async (t) => {
    t.mock.method(globalThis, 'fetch', fetchPage);

    assert.equal(await withAudubonPageDetails(AUDUBON_RESULT), AUDUBON_RESULT);
  });
}

test('every circle and page request uses the shared fetch timeout', async (t) => {
  mockServices(t);
  const timeout = t.mock.method(AbortSignal, 'timeout');

  await searchAudubonCircles('Isabella');
  const searchCalls = timeout.mock.callCount();
  await withAudubonPageDetails(AUDUBON_RESULT);

  assert.ok(searchCalls >= 1, 'the layer query sets a timeout');
  assert.equal(timeout.mock.callCount(), searchCalls + 1, 'the circle page sets a timeout');
  assert.ok(timeout.mock.calls.every((call) => call.arguments[0] === FETCH_TIMEOUT_MS));
});

test('page details do not hide an error that is not a request failure', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => {
    throw new RangeError('bug');
  });

  await assert.rejects(withAudubonPageDetails(AUDUBON_RESULT), RangeError);
});

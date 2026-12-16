import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { CBC_DATA_URL } from '@birdspotter/birding-core/audubonCircleList.ts';
import { FETCH_TIMEOUT_MS } from '@birdspotter/birding-core/http.ts';
import { fetchAudubonAreas } from './audubonSectors.ts';
import {
  AudubonSectorsDuplicateCodeError,
  AudubonSectorsRateLimitedError,
  AudubonSectorsRequestError,
  AudubonSectorsUnreachableError,
  InvalidCoordinatesError,
  InvalidGeoJsonError,
} from './errors.ts';

const SQUARE = [
  [-93.3, 44.8],
  [-93.2, 44.8],
  [-93.2, 44.9],
  [-93.3, 44.9],
  [-93.3, 44.8],
];
const HOLE = [
  [-93.28, 44.82],
  [-93.28, 44.84],
  [-93.26, 44.84],
  [-93.26, 44.82],
  [-93.28, 44.82],
];
const SECOND_SQUARE = SQUARE.map(([lng, lat]) => [lng + 0.2, lat]);

function sector(sectorId: string, name: string | null, geometry: object): object {
  return { type: 'Feature', geometry, properties: { sectorId, name } };
}

function geoJson(features: readonly object[], init?: ResponseInit): Response {
  return new Response(JSON.stringify({ type: 'FeatureCollection', features }), {
    ...init,
    headers: { 'Content-Type': 'application/geo+json', ...init?.headers },
  });
}

function mockDataServer(t: TestContext, answer: () => Response | Promise<Response>): string[] {
  const urls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    urls.push(url);
    return answer();
  });
  return urls;
}

test("reads each sector's name and outline in Audubon's order, codes taken from the names", async (t) => {
  const urls = mockDataServer(t, () =>
    geoJson([
      sector('s-12', 'Area 12 - Richfield', { type: 'Polygon', coordinates: [SQUARE, HOLE] }),
      sector('s-3', '3 - Lakes', { type: 'MultiPolygon', coordinates: [[SQUARE], [SECOND_SQUARE]] }),
    ])
  );

  const areas = await fetchAudubonAreas(' mnbl ');

  assert.deepEqual(urls, [`${CBC_DATA_URL}/circles/MNBL/sectors`]);
  assert.deepEqual(
    areas?.map(({ code, name, geometry }) => ({ code, name, geometry })),
    [
      { code: '12', name: 'Area 12 - Richfield', geometry: { type: 'Polygon', coordinates: [SQUARE, HOLE] } },
      { code: '3', name: '3 - Lakes', geometry: { type: 'MultiPolygon', coordinates: [[SQUARE], [SECOND_SQUARE]] } },
    ]
  );
});

test('a sector with no name gets a code from its place in the list', async (t) => {
  mockDataServer(t, () =>
    geoJson([
      sector('s-1', 'Area 1', { type: 'Polygon', coordinates: [SQUARE] }),
      sector('s-2', null, { type: 'Polygon', coordinates: [SECOND_SQUARE] }),
    ])
  );

  const areas = await fetchAudubonAreas('MNBL');

  assert.deepEqual(areas?.map(({ code, name }) => ({ code, name })), [
    { code: '1', name: 'Area 1' },
    { code: 'A2', name: 'A2' },
  ]);
});

test('a circle with no outlined sectors gives an empty list', async (t) => {
  mockDataServer(t, () => geoJson([]));

  assert.deepEqual(await fetchAudubonAreas('MNBL'), []);
});

test('a malformed code sends no request and gives an empty list', async (t) => {
  const urls = mockDataServer(t, () => geoJson([]));

  assert.deepEqual(await fetchAudubonAreas('M/../x'), []);
  assert.equal(urls.length, 0);
});

test('an unknown circle gives an empty list', async (t) => {
  mockDataServer(t, () => new Response(null, { status: 404 }));

  assert.deepEqual(await fetchAudubonAreas('ZZZZ'), []);
});

test('two sectors that give the same area code are refused, naming the code', async (t) => {
  mockDataServer(t, () =>
    geoJson([
      sector('s-1', 'Area 12 - North', { type: 'Polygon', coordinates: [SQUARE] }),
      sector('s-2', 'Area 3', { type: 'Polygon', coordinates: [SQUARE] }),
      sector('s-3', '12 - South', { type: 'Polygon', coordinates: [SECOND_SQUARE] }),
      sector('s-4', 'Lakes', { type: 'Polygon', coordinates: [SQUARE] }),
      sector('s-5', 'LAKES', { type: 'Polygon', coordinates: [SECOND_SQUARE] }),
    ])
  );

  await assert.rejects(
    fetchAudubonAreas('MNBL'),
    (err) => err instanceof AudubonSectorsDuplicateCodeError && err.areaCodes.join() === '12,LAKES'
  );
});

test('too many requests carries the wait the server names in seconds', async (t) => {
  mockDataServer(t, () => new Response(null, { status: 429, headers: { 'Retry-After': '42' } }));

  await assert.rejects(
    fetchAudubonAreas('MNBL'),
    (err) => err instanceof AudubonSectorsRateLimitedError && err.retryAfterSeconds === 42 && err.circleCode === 'MNBL'
  );
});

test('too many requests with no wait in seconds carries none', async (t) => {
  const headerSets: HeadersInit[] = [{}, { 'Retry-After': 'Wed, 16 Dec 2026 12:00:00 GMT' }];
  for (const headers of headerSets) {
    mockDataServer(t, () => new Response(null, { status: 429, headers }));

    await assert.rejects(
      fetchAudubonAreas('MNBL'),
      (err) => err instanceof AudubonSectorsRateLimitedError && err.retryAfterSeconds === null
    );
    t.mock.restoreAll();
  }
});

test('a failed request throws with its status', async (t) => {
  for (const status of [400, 502]) {
    mockDataServer(t, () => new Response(null, { status }));

    await assert.rejects(
      fetchAudubonAreas('MNBL'),
      (err) => err instanceof AudubonSectorsRequestError && err.status === status
    );
    t.mock.restoreAll();
  }
});

test('a network failure or timeout is unreachable, with its cause', async (t) => {
  const failures = [new TypeError('failed to fetch'), new DOMException('timed out', 'TimeoutError')];
  for (const failure of failures) {
    mockDataServer(t, () => Promise.reject(failure));

    await assert.rejects(
      fetchAudubonAreas('MNBL'),
      (err) => err instanceof AudubonSectorsUnreachableError && err.cause === failure
    );
    t.mock.restoreAll();
  }
});

test('the request gives up after the shared timeout', async (t) => {
  const timeout = t.mock.method(AbortSignal, 'timeout');
  mockDataServer(t, () => geoJson([]));

  await fetchAudubonAreas('MNBL');

  assert.deepEqual(timeout.mock.calls.map((call) => call.arguments), [[FETCH_TIMEOUT_MS]]);
});

test('an answer that is not a FeatureCollection or has a bad coordinate is rejected', async (t) => {
  mockDataServer(t, () => Response.json({ type: 'Feature' }));
  await assert.rejects(fetchAudubonAreas('MNBL'), InvalidGeoJsonError);
  t.mock.restoreAll();

  mockDataServer(t, () => geoJson([sector('s-1', 'Area 1', { type: 'Polygon', coordinates: [[[200, 44.8], ...SQUARE]] })]));
  await assert.rejects(
    fetchAudubonAreas('MNBL'),
    (err) => err instanceof InvalidCoordinatesError && err.featureName === 'Area 1'
  );
});

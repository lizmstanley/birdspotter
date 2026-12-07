import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { PlaceSearchRequestError, UnexpectedResponseError } from './errors.ts';
import { FETCH_TIMEOUT_MS } from './http.ts';
import { searchPlaces } from './placeSearch.ts';

const ISABELLA = {
  display_name: 'Isabella, Lake County, Minnesota, United States',
  lat: '47.618612',
  lon: '-91.356401',
  address: { village: 'Isabella', state: 'Minnesota', country: 'United States' },
};

/** Answers every request with the response `answer` makes; returns the URLs requested. */
function mockNominatim(t: TestContext, answer: () => Response | Promise<Response>): string[] {
  const urls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (input: string) => {
    urls.push(input);
    return answer();
  });
  return urls;
}

test('a place comes back with its short name, region, and rounded position', async (t) => {
  mockNominatim(t, () => Response.json([ISABELLA]));

  assert.deepEqual(await searchPlaces('Isabella'), [
    {
      name: 'Isabella, Lake County',
      shortName: 'Isabella',
      state: 'Minnesota',
      country: 'United States',
      lat: 47.61861,
      lng: -91.3564,
    },
  ]);
});

test('a place with no address gets its short name from the full name and no region', async (t) => {
  mockNominatim(t, () => Response.json([{ display_name: 'Mount Kenya, Kenya', lat: '-0.15', lon: '37.31' }]));

  const [place] = await searchPlaces('Mount Kenya');

  assert.equal(place.shortName, 'Mount Kenya');
  assert.equal(place.state, null);
  assert.equal(place.country, null);
});

test('the search sends the trimmed text once, with the shared timeout', async (t) => {
  const urls = mockNominatim(t, () => Response.json([]));
  const timeout = t.mock.method(AbortSignal, 'timeout');

  assert.deepEqual(await searchPlaces('  Grand Marais & Lutsen '), []);

  assert.equal(urls.length, 1);
  const url = new URL(urls[0]);
  assert.equal(url.hostname, 'nominatim.openstreetmap.org');
  assert.equal(url.searchParams.get('q'), 'Grand Marais & Lutsen');
  assert.deepEqual(
    timeout.mock.calls.map((call) => call.arguments[0]),
    [FETCH_TIMEOUT_MS]
  );
});

test('search text shorter than two letters sends no request', async (t) => {
  const urls = mockNominatim(t, () => Response.json([ISABELLA]));

  assert.deepEqual(await searchPlaces(' I '), []);
  assert.deepEqual(urls, []);
});

test('an error status is reported with the status', async (t) => {
  mockNominatim(t, () => new Response('slow down', { status: 429 }));

  await assert.rejects(searchPlaces('Isabella'), (err) => err instanceof PlaceSearchRequestError && err.status === 429);
});

for (const [why, body] of [
  ['is not a list', { error: 'busy' }],
  ['holds a place with a latitude that is not a number', [{ ...ISABELLA, lat: 'north' }]],
  ['holds a place with a longitude off the globe', [{ ...ISABELLA, lon: '-191' }]],
  ['holds a place with no name', [{ lat: '47.6', lon: '-91.3' }]],
] as const) {
  test(`an answer that ${why} is reported instead of shown`, async (t) => {
    mockNominatim(t, () => Response.json(body));

    await assert.rejects(
      searchPlaces('Isabella'),
      (err) => err instanceof UnexpectedResponseError && err.source === 'nominatim'
    );
  });
}

test('a network failure reaches the caller', async (t) => {
  mockNominatim(t, () => Promise.reject(new TypeError('fetch failed')));

  await assert.rejects(searchPlaces('Isabella'), TypeError);
});

import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { CIRCLES_WORKER_URL } from './audubonCircleList.ts';
import { findAudubonCirclesNear, searchAudubonCircles, withAudubonPageDetails, type AudubonCircleResult } from './audubonCircles.ts';
import { AudubonCircleListError } from './errors.ts';

// Node has no Cache Storage, so these tests run as a browser without it: the list comes from the worker each time.
const BLOOMINGTON = {
  abbreviation: 'MNBL',
  circleName: 'Bloomington',
  stateProvinceId: 'MN',
  position: { latitude: 44.8151, longitude: -93.2212 },
  countDate: '2026-12-19',
};

function listed(abbreviation: string, circleName: string, latitude = 44.8, longitude = -93.2) {
  return { ...BLOOMINGTON, abbreviation, circleName, position: { latitude, longitude } };
}

/** Serves the circle list and circle details from a stand-in worker. */
function mockWorker(t: TestContext, circles: readonly unknown[], details?: () => Response | Promise<Response>): string[] {
  const urls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    urls.push(url);
    if (url === `${CIRCLES_WORKER_URL}/circles`) return Response.json(circles);
    if (url.startsWith(`${CIRCLES_WORKER_URL}/circles/`) && details) return details();
    throw new Error(`unexpected request ${url}`);
  });
  return urls;
}

test('the search matches a code or a word of the name, exact code first, then by name', async (t) => {
  mockWorker(t, [listed('MNBR', 'Brainerd'), listed('MNMI', 'Minneapolis North'), listed('WIMI', 'Milwaukee'), listed('MNBL', 'Bloomington')]);

  assert.deepEqual((await searchAudubonCircles(' mnmi ')).map((r) => r.code), ['MNMI']);
  assert.deepEqual((await searchAudubonCircles('mi')).map((r) => r.code), ['MNBL', 'WIMI', 'MNMI']);
  assert.deepEqual((await searchAudubonCircles('MN')).map((r) => r.code), ['MNBL', 'MNBR', 'MNMI']);
});

test('the exact code comes first even when more than 20 circles match', async (t) => {
  const many = Array.from({ length: 30 }, (_, i) => listed(`MNA${String(i).padStart(2, '0')}`, `Aardvark ${i}`));
  mockWorker(t, [...many, listed('MNAB', 'Zebra Lake')]);

  const results = await searchAudubonCircles('MNAB');

  assert.equal(results[0].code, 'MNAB');
});

test('a search lists at most 20 circles', async (t) => {
  mockWorker(t, Array.from({ length: 30 }, (_, i) => listed(`MN${String(i).padStart(2, '0')}`, `Lake ${i}`)));

  assert.equal((await searchAudubonCircles('lake')).length, 20);
});

test('a found circle links to its Audubon page and carries the listed count date', async (t) => {
  mockWorker(t, [BLOOMINGTON]);

  assert.deepEqual(await searchAudubonCircles('bloom'), [
    {
      code: 'MNBL',
      name: 'Bloomington',
      state: 'MN',
      lat: 44.8151,
      lng: -93.2212,
      source: 'audubon',
      joinUrl: 'https://cbc.audubon.org/en/join/circles/MNBL',
      countDate: '2026-12-19',
    },
  ]);
});

test('search text shorter than two letters sends no request', async (t) => {
  const urls = mockWorker(t, [BLOOMINGTON]);

  assert.deepEqual(await searchAudubonCircles(' M '), []);
  assert.equal(urls.length, 0);
});

test('a search that cannot load the list says so instead of finding nothing', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('not ready', { status: 503 }));

  await assert.rejects(searchAudubonCircles('bloom'), AudubonCircleListError);
  await assert.rejects(findAudubonCirclesNear([-93.16, 44.46], 50), AudubonCircleListError);
});

const NORTHFIELD: [number, number] = [-93.16, 44.46];

test('nearby circles come nearest first, within the distance, at most 20', async (t) => {
  const farther = Array.from({ length: 25 }, (_, i) => listed(`MNX${String(i).padStart(2, '0')}`, `Farther ${i}`, 45 + i / 100, -93.3));
  mockWorker(t, [
    ...farther,
    listed('MNNF', 'Northfield', 44.46, -93.16),
    listed('MNFA', 'Faribault', 44.29, -93.27),
    listed('MNDU', 'Duluth', 46.79, -92.1),
  ]);

  const results = await findAudubonCirclesNear(NORTHFIELD, 50);

  assert.equal(results.length, 20);
  assert.deepEqual(results.slice(0, 3).map((r) => r.code), ['MNNF', 'MNFA', 'MNX00']);
  assert.ok(!results.some((r) => r.code === 'MNDU'), 'Duluth is over 150 miles away');
});

const AUDUBON_RESULT: AudubonCircleResult = {
  code: 'MNBL',
  name: 'Bloomington',
  state: 'MN',
  lat: 44.8151,
  lng: -93.2212,
  source: 'audubon',
  joinUrl: 'https://cbc.audubon.org/en/join/circles/MNBL',
};

test('page details add the visible compiler and count date', async (t) => {
  mockWorker(t, [], () =>
    Response.json({
      code: 'MNBL',
      name: 'Bloomington',
      stateProvinceId: 'MN',
      position: { latitude: 44.8151, longitude: -93.2212 },
      countDate: '2026-12-19',
      leaders: [{ fullName: 'Pat Compiler', email: 'pat@example.com' }],
    })
  );

  const result = await withAudubonPageDetails(AUDUBON_RESULT);

  assert.equal(result.compilerName, 'Pat Compiler');
  assert.equal(result.compilerEmail, 'pat@example.com');
  assert.equal(result.countDate, '2026-12-19');
  assert.equal(result.hasAudubonPageDetails, true);
});

for (const [why, details] of [
  ['answers with an error status', async () => new Response('down', { status: 502 })],
  ['cannot be reached', async () => Promise.reject(new TypeError('fetch failed'))],
  ['has no such circle', async () => new Response(null, { status: 404 })],
] as const) {
  test(`page details are skipped when the worker ${why}`, async (t) => {
    mockWorker(t, [], details);

    assert.equal(await withAudubonPageDetails(AUDUBON_RESULT), AUDUBON_RESULT);
  });
}

test('page details do not hide an error that is not a request failure', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => {
    throw new RangeError('bug');
  });

  await assert.rejects(withAudubonPageDetails(AUDUBON_RESULT), RangeError);
});

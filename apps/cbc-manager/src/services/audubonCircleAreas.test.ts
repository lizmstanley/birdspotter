import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { CBC_DATA_URL } from '@birdspotter/birding-core/audubonCircleList.ts';
import { circleAddedNotice, loadAudubonAreas } from './audubonCircleAreas.ts';
import { AudubonSectorsRequestError } from './errors.ts';

const SQUARE = [
  [-93.3, 44.8],
  [-93.2, 44.8],
  [-93.2, 44.9],
  [-93.3, 44.9],
  [-93.3, 44.8],
];

function mockDataServer(t: TestContext, answer: () => Response): string[] {
  const urls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    urls.push(url);
    return answer();
  });
  return urls;
}

function sectors(names: readonly string[]): Response {
  const features = names.map((name, i) => ({
    type: 'Feature',
    geometry: { type: 'Polygon', coordinates: [SQUARE] },
    properties: { sectorId: `s-${i}`, name },
  }));
  return new Response(JSON.stringify({ type: 'FeatureCollection', features }));
}

test("a circle with outlined sectors gives them as its areas", async (t) => {
  const urls = mockDataServer(t, () => sectors(['Area 12 - Richfield', '3 - Lakes']));

  const result = await loadAudubonAreas('MNBL');

  assert.deepEqual(urls, [`${CBC_DATA_URL}/circles/MNBL/sectors`]);
  assert.equal(result.status, 'found');
  assert.deepEqual(
    result.status === 'found' ? result.areas.map(({ code, name }) => ({ code, name })) : [],
    [
      { code: '12', name: 'Area 12 - Richfield' },
      { code: '3', name: '3 - Lakes' },
    ]
  );
});

test('a circle with no outlined sectors gives none', async (t) => {
  mockDataServer(t, () => sectors([]));

  assert.deepEqual(await loadAudubonAreas('MNBL'), { status: 'none' });
});

test('a failed fetch gives the error instead of throwing', async (t) => {
  mockDataServer(t, () => new Response(null, { status: 503 }));

  const result = await loadAudubonAreas('MNBL');

  assert.equal(result.status, 'failed');
  assert.ok(result.status === 'failed' && result.error instanceof AudubonSectorsRequestError && result.error.status === 503);
});

test('a circle not from Audubon gets the plain added message', () => {
  assert.deepEqual(circleAddedNotice('MNIS', 'Isabella', 0, undefined), {
    message: 'Added MNIS (Isabella) to My Circles.',
    isProblem: false,
  });
});

test('found areas report how many were saved', () => {
  const areas = { status: 'found', areas: [] } as const;

  assert.deepEqual(circleAddedNotice('MNBL', 'Bloomington', 12, areas), {
    message: 'Added MNBL (Bloomington) to My Circles with 12 areas from Audubon.',
    isProblem: false,
  });
  assert.equal(
    circleAddedNotice('MNBL', 'Bloomington', 1, areas).message,
    'Added MNBL (Bloomington) to My Circles with 1 area from Audubon.'
  );
});

test('no outlined sectors says the circle has no areas yet', () => {
  assert.deepEqual(circleAddedNotice('MNBL', 'Bloomington', 0, { status: 'none' }), {
    message: 'Added MNBL (Bloomington) to My Circles. Audubon has no area outlines for MNBL, so it has no areas yet.',
    isProblem: false,
  });
});

test('a failed fetch is a problem that says why and how to load them later', () => {
  const notice = circleAddedNotice('MNBL', 'Bloomington', 0, {
    status: 'failed',
    error: new AudubonSectorsRequestError('MNBL', 503),
  });

  assert.equal(notice.isProblem, true);
  assert.equal(
    notice.message,
    'Added MNBL (Bloomington) to My Circles with no areas. Its Audubon areas did not load: ' +
      'audubonSectors: the area outlines request failed. (HTTP 503) ' +
      'To load them later, delete the circle and add it again, or import a KML, KMZ, or GeoJSON file on the map.'
  );
});

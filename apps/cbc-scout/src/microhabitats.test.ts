import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  loadMicrohabitats,
  MICROHABITAT_URL,
  MicrohabitatFormatError,
  parseMicrohabitats,
  spotsShownFor,
  type MicrohabitatFormatProblem,
  type MicrohabitatSet,
} from './microhabitats.ts';
import type { SavedEntry } from './savedAreas.ts';
import { areaData } from './testing/areaFixtures.ts';

// A copy of the file bloomingtoncbc.org published, in format version 1.
const PUBLISHED = readFileSync(join(import.meta.dirname, 'testing', 'mnbl-microhabitats.json'), 'utf8');

type Raw = Record<string, unknown> & { spots: Record<string, unknown>[] };

function published(): Raw {
  return JSON.parse(PUBLISHED) as Raw;
}

function withSpot(index: number, changes: Record<string, unknown>): string {
  const raw = published();
  raw.spots[index] = { ...raw.spots[index], ...changes };
  return JSON.stringify(raw);
}

function withoutSpotField(field: string): string {
  const raw = published();
  Reflect.deleteProperty(raw.spots[0], field);
  return JSON.stringify(raw);
}

function problemOf(body: string): MicrohabitatFormatProblem | null {
  try {
    parseMicrohabitats(body);
    return null;
  } catch (err) {
    if (err instanceof MicrohabitatFormatError) return err.problem;
    throw err;
  }
}

test('reads the published file, filling in each spot from the shared lists', () => {
  const raw = published();
  const first = raw.spots[0] as { t: number[]; an: number; w: number };
  const targets = raw.targets as Record<string, unknown>[];

  const set = parseMicrohabitats(PUBLISHED);

  assert.equal(set.spots.length, 400);
  assert.equal(set.forecastLabel, raw.forecastLabel);
  assert.equal(set.attribution, raw.attribution);
  assert.deepEqual(set.spots[0], {
    id: 'dnr-spring-a18-1',
    area: '18',
    name: 'Hay Springs',
    microhabitat: 'groundwater_seep',
    habitatLabel: 'Groundwater Spring / Seep',
    accessLabel: 'Roadside / Overlook',
    detail: 'MN DNR Spring (depression_water_table)',
    accessNote: (raw.accessNotes as string[])[first.an],
    weatherNote: (raw.weatherSummaries as string[])[first.w],
    targets: first.t.map((index) => {
      const { species, weatherFit, effortFit, owlWindow, tactic } = targets[index];
      return { species, weatherFit, effortFit, owlWindow, tactic };
    }),
    lng: -93.21899,
    lat: 44.85651,
  });
});

test('leaves out a private outreach spot and keeps the rest', () => {
  const raw = published();
  const privateId = raw.spots[3].id;

  const set = parseMicrohabitats(withSpot(3, { accessTier: 'private_outreach_candidate' }));

  assert.equal(set.spots.length, 399);
  assert.ok(!set.spots.some((spot) => spot.id === privateId));
});

test('reads a circle code in any case', () => {
  assert.equal(parseMicrohabitats(JSON.stringify({ ...published(), circleCode: 'mnbl' })).spots.length, 400);
});

test('reads a spot with no detail, access note, weather note, or targets as having none', () => {
  const raw = published();
  for (const field of ['detail', 'an', 'w', 't']) Reflect.deleteProperty(raw.spots[0], field);

  const [spot] = parseMicrohabitats(JSON.stringify(raw)).spots;

  assert.deepEqual([spot.detail, spot.accessNote, spot.weatherNote, spot.targets], ['', '', '', []]);
});

test('reads a target with only its species as having no fit, owl window, or tactic', () => {
  const raw = published();
  raw.targets = [{ species: 'Made-up Wren' }];
  raw.spots = [{ ...raw.spots[0], t: [0] }];

  const [spot] = parseMicrohabitats(JSON.stringify(raw)).spots;

  assert.deepEqual(spot.targets, [{ species: 'Made-up Wren', weatherFit: '', effortFit: '', owlWindow: '', tactic: '' }]);
});

const REJECTED: readonly (readonly [string, () => string, MicrohabitatFormatProblem])[] = [
  ['text that is not JSON', () => PUBLISHED.slice(0, 1000), 'json'],
  ['a list instead of an object', () => '[]', 'fields'],
  ['a format version CBC Scout does not read', () => JSON.stringify({ ...published(), schemaVersion: 2 }), 'version'],
  ['no format version', () => JSON.stringify({ ...published(), schemaVersion: undefined }), 'version'],
  ["another circle's code", () => JSON.stringify({ ...published(), circleCode: 'MNMI' }), 'circle'],
  ['no attribution', () => JSON.stringify({ ...published(), attribution: '' }), 'fields'],
  ['no spots list', () => JSON.stringify({ ...published(), spots: undefined }), 'fields'],
  ['a target with no species', () => JSON.stringify({ ...published(), targets: [{ tier: 'x' }] }), 'fields'],
  ['a target with a tactic that is not text', () => JSON.stringify({ ...published(), targets: [{ species: 'x', tactic: 1 }] }), 'fields'],
  ['a spot with a detail that is not text', () => withSpot(0, { detail: ['x'] }), 'spot'],
  ['a spot with no latitude', () => withoutSpotField('lat'), 'spot'],
  ['a spot with no access tier', () => withoutSpotField('accessTier'), 'spot'],
  ['a spot with no area', () => withoutSpotField('area'), 'spot'],
  ['a spot pointing past the targets', () => withSpot(0, { t: [0, 999] }), 'spot'],
  ['a spot pointing past the access notes', () => withSpot(0, { an: -1 }), 'spot'],
  ['a spot pointing past the weather notes', () => withSpot(0, { w: 1.5 }), 'spot'],
  ["a spot with another spot's ID", () => withSpot(1, { id: published().spots[0].id }), 'spot'],
];

for (const [what, body, problem] of REJECTED) {
  test(`rejects ${what}`, () => {
    assert.equal(problemOf(body()), problem);
  });
}

test("shows an area's spots, matched on its area code in any case", () => {
  const set = parseMicrohabitats(PUBLISHED);
  const area: SavedEntry = { kind: 'area', key: 'MNBL/7', payload: '', data: areaData({ circleCode: 'mnbl', areaCode: '7' }) };
  const lettered: MicrohabitatSet = { ...set, spots: [{ ...set.spots[0], area: '7a' }] };

  assert.deepEqual(new Set(spotsShownFor(set, area).map((spot) => spot.area)), new Set(['7']));
  assert.equal(spotsShownFor(set, area).length, 50);
  assert.equal(
    spotsShownFor(lettered, { ...area, data: areaData({ areaCode: '7A' }) }).length,
    1
  );
});

test('shows every spot on a circle with no area', () => {
  const set = parseMicrohabitats(PUBLISHED);
  const circle: SavedEntry = {
    kind: 'circle',
    key: 'MNBL',
    circle: { code: 'MNBL', name: 'Bloomington', center: [-93.22, 44.82], countDate: null },
  };

  assert.equal(spotsShownFor(set, circle).length, 400);
});

/** An in-memory Cache Storage holding one cache, enough for the file's one saved response. */
function installCaches(t: TestContext): Map<string, Response> {
  const entries = new Map<string, Response>();
  const cache = {
    match: async (url: string) => entries.get(url)?.clone(),
    put: async (url: string, response: Response) => {
      entries.set(url, response);
    },
  };
  setCaches(t, { open: async () => cache } as unknown as CacheStorage);
  return entries;
}

// Node has no Cache Storage global to mock, so each test defines its own and removes it after.
function setCaches(t: TestContext, value: CacheStorage | undefined): void {
  Object.defineProperty(globalThis, 'caches', { value, configurable: true, writable: true });
  t.after(() => {
    Reflect.deleteProperty(globalThis, 'caches');
  });
}

function mockSite(t: TestContext, answer: () => Response): (string | null)[] {
  const sentEtags: (string | null)[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
    assert.equal(url, MICROHABITAT_URL);
    sentEtags.push(new Headers(init?.headers).get('If-None-Match'));
    return answer();
  });
  return sentEtags;
}

async function spotCounts(signal = new AbortController().signal): Promise<number[]> {
  const counts: number[] = [];
  for await (const set of loadMicrohabitats(signal)) counts.push(set.spots.length);
  return counts;
}

const ONE_PRIVATE = withSpot(0, { accessTier: 'private_outreach_candidate' });

function savedResponse(body: string, etag = '"old"'): Response {
  return new Response(body, { headers: { ETag: etag } });
}

test('downloads and saves the file when the phone has no copy', async (t) => {
  const saved = installCaches(t);
  const sentEtags = mockSite(t, () => new Response(PUBLISHED, { headers: { ETag: '"new"' } }));

  assert.deepEqual(await spotCounts(), [400]);
  assert.deepEqual(sentEtags, [null]);
  assert.equal(saved.get(MICROHABITAT_URL)?.headers.get('ETag'), '"new"');
  assert.equal(await saved.get(MICROHABITAT_URL)?.text(), PUBLISHED);
});

test('shows the saved copy, then a newer file that passes the checks', async (t) => {
  const saved = installCaches(t);
  saved.set(MICROHABITAT_URL, savedResponse(ONE_PRIVATE));
  const sentEtags = mockSite(t, () => new Response(PUBLISHED, { headers: { ETag: '"new"' } }));

  assert.deepEqual(await spotCounts(), [399, 400]);
  assert.deepEqual(sentEtags, ['"old"']);
  assert.equal(await saved.get(MICROHABITAT_URL)?.text(), PUBLISHED);
});

test('shows only the saved copy when the file has not changed', async (t) => {
  const saved = installCaches(t);
  saved.set(MICROHABITAT_URL, savedResponse(PUBLISHED));
  mockSite(t, () => new Response(null, { status: 304 }));

  assert.deepEqual(await spotCounts(), [400]);
});

const FAILED_DOWNLOADS: readonly (readonly [string, () => Response])[] = [
  ['in a format version it does not read', () => new Response(JSON.stringify({ ...published(), schemaVersion: 2 }))],
  ['that fails its checks', () => new Response(withoutSpotField('lng'))],
  ['the site refuses', () => new Response('gone', { status: 404 })],
  [
    'that never arrives',
    () => {
      throw new TypeError('Failed to fetch');
    },
  ],
];

for (const [what, answer] of FAILED_DOWNLOADS) {
  test(`keeps the saved copy over a file ${what}`, async (t) => {
    const saved = installCaches(t);
    saved.set(MICROHABITAT_URL, savedResponse(ONE_PRIVATE));
    mockSite(t, answer);

    assert.deepEqual(await spotCounts(), [399]);
    assert.equal(await saved.get(MICROHABITAT_URL)?.text(), ONE_PRIVATE);
  });
}

test('asks for the whole file when the saved copy is in a version it no longer reads', async (t) => {
  const saved = installCaches(t);
  saved.set(MICROHABITAT_URL, savedResponse(JSON.stringify({ ...published(), schemaVersion: 0 })));
  const sentEtags = mockSite(t, () => new Response(PUBLISHED));

  assert.deepEqual(await spotCounts(), [400]);
  assert.deepEqual(sentEtags, [null]);
});

test('asks for nothing and saves nothing once stopped', async (t) => {
  const saved = installCaches(t);
  saved.set(MICROHABITAT_URL, savedResponse(ONE_PRIVATE));
  const sentEtags = mockSite(t, () => new Response(PUBLISHED));

  assert.deepEqual(await spotCounts(AbortSignal.abort()), [399]);
  assert.deepEqual(sentEtags, []);
  assert.equal(await saved.get(MICROHABITAT_URL)?.text(), ONE_PRIVATE);
});

test('downloads the file where the browser has no AbortSignal.any', async (t) => {
  installCaches(t);
  mockSite(t, () => new Response(PUBLISHED));
  const any = Object.getOwnPropertyDescriptor(AbortSignal, 'any');
  Reflect.deleteProperty(AbortSignal, 'any');
  t.after(() => {
    if (any) Object.defineProperty(AbortSignal, 'any', any);
  });

  assert.deepEqual(await spotCounts(), [400]);
});

test('stops the request when stopped while it waits', async (t) => {
  installCaches(t);
  const stop = new AbortController();
  t.mock.method(globalThis, 'fetch', (_url: string, init?: RequestInit) => {
    const sent = init?.signal;
    stop.abort();
    return Promise.reject(sent?.aborted ? sent.reason : new Error('test: the request was not stopped'));
  });

  assert.deepEqual(await spotCounts(stop.signal), []);
});

test('saves nothing when stopped while the file arrives', async (t) => {
  const saved = installCaches(t);
  const stop = new AbortController();
  mockSite(t, () => {
    stop.abort();
    return new Response(PUBLISHED);
  });

  assert.deepEqual(await spotCounts(stop.signal), []);
  assert.equal(saved.size, 0);
});

test('shows no spots with no saved copy and no file', async (t) => {
  setCaches(t, undefined);
  mockSite(t, () => new Response('down', { status: 503 }));

  assert.deepEqual(await spotCounts(), []);
});

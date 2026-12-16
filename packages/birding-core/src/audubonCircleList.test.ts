import { test, type TestContext } from 'node:test';
import { setImmediate as nextTurn } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { CBC_DATA_URL, loadCircleList } from './audubonCircleList.ts';
import { AudubonCircleListError } from './errors.ts';
import { FETCH_TIMEOUT_MS } from './http.ts';

const LIST_URL = `${CBC_DATA_URL}/circles`;
const YEAR_MS = 365 * 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-12-10T12:00:00Z');

const BLOOMINGTON = {
  abbreviation: 'MNBL',
  circleName: 'Bloomington',
  regionName: 'Minnesota',
  countryId: 'US',
  stateProvinceId: 'MN',
  position: { latitude: 44.8151, longitude: -93.2212 },
  countDate: '2026-12-19',
  registrationStatus: 'open',
};
const OLD_LIST = JSON.stringify([{ ...BLOOMINGTON, circleName: 'Old name' }]);

/** An in-memory Cache Storage holding one cache, keyed by URL. */
function installCaches(t: TestContext): Map<string, Response> {
  const entries = new Map<string, Response>();
  const urlOf = (key: string | Request) => (typeof key === 'string' ? key : key.url);
  const cache = {
    match: async (key: string | Request) => entries.get(urlOf(key))?.clone(),
    put: async (key: string | Request, response: Response) => {
      entries.set(urlOf(key), response);
    },
    keys: async () => [...entries.keys()].map((url) => new Request(url)),
    delete: async (key: string | Request) => entries.delete(urlOf(key)),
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

function savedCopy(body: string, savedAt: number, etag = '"old"'): Response {
  return new Response(body, { headers: { ETag: etag, 'X-Saved-At': String(savedAt) } });
}

interface Sent {
  readonly url: string;
  readonly ifNoneMatch: string | null;
  readonly signal: AbortSignal | undefined;
}

function mockDataServer(t: TestContext, answer: () => Response | Promise<Response>): Sent[] {
  const sent: Sent[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
    sent.push({ url, ifNoneMatch: new Headers(init?.headers).get('If-None-Match'), signal: init?.signal ?? undefined });
    return answer();
  });
  return sent;
}

test('a copy saved less than a year ago is used without asking the data server', async (t) => {
  installCaches(t).set(LIST_URL, savedCopy(OLD_LIST, NOW - YEAR_MS + 1000));
  const sent = mockDataServer(t, () => Response.json([BLOOMINGTON]));

  const circles = await loadCircleList(NOW);

  assert.equal(sent.length, 0);
  assert.equal(circles[0].name, 'Old name');
});

test('a copy saved under an earlier server address serves a search with no signal', async (t) => {
  installCaches(t).set('https://earlier.example/circles', savedCopy(OLD_LIST, NOW - 1000));
  const sent = mockDataServer(t, () => Promise.reject(new TypeError('Failed to fetch')));

  const circles = await loadCircleList(NOW);

  assert.equal(sent.length, 0);
  assert.equal(circles[0].name, 'Old name');
});

test('a copy from an earlier server address is checked with its ETag, then kept only under the current address', async (t) => {
  const entries = installCaches(t);
  entries.set('https://earlier.example/circles', savedCopy(OLD_LIST, NOW - YEAR_MS));
  const sent = mockDataServer(t, () => new Response(null, { status: 304 }));

  await loadCircleList(NOW);
  await settle();

  assert.deepEqual(sent.map((s) => [s.url, s.ifNoneMatch]), [[LIST_URL, '"old"']]);
  assert.deepEqual([...entries.keys()], [LIST_URL]);
});

/** Lets the background refresh, which only touches in-memory stand-ins, run to its end. */
async function settle(): Promise<void> {
  for (let turn = 0; turn < 5; turn++) await nextTurn();
}

test('a year-old copy is returned at once and checked with its ETag; a 304 keeps it for another year', async (t) => {
  const entries = installCaches(t);
  entries.set(LIST_URL, savedCopy(OLD_LIST, NOW - YEAR_MS));
  const sent = mockDataServer(t, () => new Response(null, { status: 304 }));

  const circles = await loadCircleList(NOW);
  await settle();

  assert.equal(circles[0].name, 'Old name');
  assert.deepEqual(sent.map((s) => [s.url, s.ifNoneMatch]), [[LIST_URL, '"old"']]);
  assert.equal(entries.get(LIST_URL)?.headers.get('X-Saved-At'), String(NOW));
});

test('a copy saved in the future is checked, since the clock was wrong when it was saved', async (t) => {
  installCaches(t).set(LIST_URL, savedCopy(OLD_LIST, NOW + YEAR_MS));
  const sent = mockDataServer(t, () => new Response(null, { status: 304 }));

  await loadCircleList(NOW);
  await settle();

  assert.equal(sent.length, 1);
});

test('a new list replaces a stale copy for the next search', async (t) => {
  const entries = installCaches(t);
  entries.set(LIST_URL, savedCopy(OLD_LIST, NOW - 2 * YEAR_MS));
  mockDataServer(t, () => Response.json([BLOOMINGTON], { headers: { ETag: '"new"' } }));

  assert.equal((await loadCircleList(NOW))[0].name, 'Old name');
  await settle();

  assert.deepEqual(await loadCircleList(NOW), [
    { code: 'MNBL', name: 'Bloomington', state: 'MN', lat: 44.8151, lng: -93.2212, countDate: '2026-12-19' },
  ]);
  assert.equal(entries.get(LIST_URL)?.headers.get('ETag'), '"new"');
});

test('searches during one slow check share its request', async (t) => {
  installCaches(t).set(LIST_URL, savedCopy(OLD_LIST, NOW - 2 * YEAR_MS));
  let answer: (res: Response) => void = () => undefined;
  const answered = new Promise<Response>((resolve) => {
    answer = resolve;
  });
  const sent = mockDataServer(t, () => answered);

  const circles = await Promise.all([loadCircleList(NOW), loadCircleList(NOW), loadCircleList(NOW)]);
  answer(new Response(null, { status: 304 }));
  await settle();

  assert.deepEqual(circles.map((list) => list[0].name), ['Old name', 'Old name', 'Old name']);
  assert.equal(sent.length, 1);
});

for (const [why, answer] of [
  ['answers with an error', () => new Response('down', { status: 503 })],
  ['cannot be reached', () => Promise.reject(new TypeError('network down'))],
  ['sends something that is not a list', () => Response.json({ oops: true })],
] as const) {
  test(`a stale copy stays, to be checked again, when the data server ${why}`, async (t) => {
    const entries = installCaches(t);
    entries.set(LIST_URL, savedCopy(OLD_LIST, NOW - 2 * YEAR_MS));
    const sent = mockDataServer(t, answer);

    assert.equal((await loadCircleList(NOW))[0].name, 'Old name');
    await settle();
    assert.equal((await loadCircleList(NOW))[0].name, 'Old name');
    await settle();

    assert.equal(entries.get(LIST_URL)?.headers.get('X-Saved-At'), String(NOW - 2 * YEAR_MS));
    assert.equal(sent.length, 2);
  });
}

test('with no copy, a failed list request throws with its status', async (t) => {
  installCaches(t);
  mockDataServer(t, () => new Response('not ready', { status: 503 }));

  await assert.rejects(loadCircleList(NOW), (err) => err instanceof AudubonCircleListError && err.status === 503);
});

test('with no copy and no network, the list error keeps the cause', async (t) => {
  installCaches(t);
  const cause = new TypeError('network down');
  mockDataServer(t, () => Promise.reject(cause));

  await assert.rejects(loadCircleList(NOW), (err) => err instanceof AudubonCircleListError && err.status === null && err.cause === cause);
});

test('circles with no code or no usable center are left out', async (t) => {
  installCaches(t);
  mockDataServer(t, () =>
    Response.json([
      BLOOMINGTON,
      { ...BLOOMINGTON, abbreviation: '' },
      { ...BLOOMINGTON, abbreviation: 'OFFG', position: { latitude: 95, longitude: 0 } },
      { ...BLOOMINGTON, abbreviation: 'NOPO', position: null },
    ])
  );

  assert.deepEqual((await loadCircleList(NOW)).map((c) => c.code), ['MNBL']);
});

test('without Cache Storage the list comes from the server each time', async (t) => {
  setCaches(t, undefined);
  const sent = mockDataServer(t, () => Response.json([BLOOMINGTON]));

  await loadCircleList(NOW);
  await loadCircleList(NOW);

  assert.equal(sent.length, 2);
});

test('the list request uses the shared fetch timeout', async (t) => {
  installCaches(t);
  const timeout = t.mock.method(AbortSignal, 'timeout');
  const sent = mockDataServer(t, () => Response.json([BLOOMINGTON]));

  await loadCircleList(NOW);

  assert.deepEqual(timeout.mock.calls.map((call) => call.arguments), [[FETCH_TIMEOUT_MS]]);
  assert.equal(sent[0].signal, timeout.mock.calls[0].result);
});

test('an error that is not a request failure is not hidden', async (t) => {
  installCaches(t);
  mockDataServer(t, () => {
    throw new RangeError('bug');
  });

  await assert.rejects(loadCircleList(NOW), RangeError);
});

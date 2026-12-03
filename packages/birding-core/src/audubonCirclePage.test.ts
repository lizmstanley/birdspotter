import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { CIRCLES_WORKER_URL } from './audubonCircleList.ts';
import { fetchAudubonCircleDetails } from './audubonCirclePage.ts';
import { AudubonRequestError, AudubonUnreachableError } from './errors.ts';
import { FETCH_TIMEOUT_MS } from './http.ts';

const TESTVILLE = {
  code: 'TEST',
  name: 'Testville',
  regionName: 'Minnesota',
  countryId: 'US',
  stateProvinceId: 'MN',
  position: { latitude: 44.5, longitude: -93.25 },
  countDate: '2026-12-19',
  registrationStatus: 'open',
  circleDescription: 'Plain text.',
  leaders: [
    { fullName: 'Pat Compiler', email: 'pat@example.com' },
    { fullName: 'Second Leader', email: 'second@example.com' },
  ],
};

function mockWorker(t: TestContext, answer: () => Response | Promise<Response>): string[] {
  const urls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    urls.push(url);
    return answer();
  });
  return urls;
}

test('reads count date, center, and the first visible leader from the worker', async (t) => {
  const urls = mockWorker(t, () => Response.json(TESTVILLE));

  const details = await fetchAudubonCircleDetails(' test ');

  assert.deepEqual(urls, [`${CIRCLES_WORKER_URL}/circles/TEST`]);
  assert.deepEqual(details, {
    code: 'TEST',
    name: 'Testville',
    stateProvince: 'MN',
    lat: 44.5,
    lng: -93.25,
    countDate: '2026-12-19',
    compilerName: 'Pat Compiler',
    compilerEmail: 'pat@example.com',
    pageUrl: 'https://cbc.audubon.org/en/join/circles/TEST',
  });
});

test('a circle with no visible leader has no compiler', async (t) => {
  mockWorker(t, () => Response.json({ ...TESTVILLE, leaders: [] }));

  const details = await fetchAudubonCircleDetails('TEST');

  assert.equal(details?.compilerName, null);
  assert.equal(details?.compilerEmail, null);
});

test('a malformed code sends no request', async (t) => {
  const urls = mockWorker(t, () => Response.json(TESTVILLE));

  assert.equal(await fetchAudubonCircleDetails('M/../x'), null);
  assert.equal(urls.length, 0);
});

test('an unknown circle is null', async (t) => {
  mockWorker(t, () => new Response(null, { status: 404 }));

  assert.equal(await fetchAudubonCircleDetails('ZZZZ'), null);
});

test('a failed request throws with its status', async (t) => {
  mockWorker(t, () => new Response(null, { status: 502 }));

  await assert.rejects(fetchAudubonCircleDetails('TEST'), (err) => err instanceof AudubonRequestError && err.status === 502);
});

test('an answer for another circle is a failed request', async (t) => {
  mockWorker(t, () => Response.json({ ...TESTVILLE, code: 'OTHR' }));

  await assert.rejects(fetchAudubonCircleDetails('TEST'), AudubonRequestError);
});

test('a network failure or timeout is unreachable, with the shared timeout', async (t) => {
  const timeout = t.mock.method(AbortSignal, 'timeout');
  mockWorker(t, () => Promise.reject(new DOMException('timed out', 'TimeoutError')));

  await assert.rejects(fetchAudubonCircleDetails('TEST'), AudubonUnreachableError);
  assert.deepEqual(timeout.mock.calls.map((call) => call.arguments), [[FETCH_TIMEOUT_MS]]);
});

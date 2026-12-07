import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { CBC_DATA_URL } from './audubonCircleList.ts';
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

function mockDataServer(t: TestContext, answer: () => Response | Promise<Response>): string[] {
  const urls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    urls.push(url);
    return answer();
  });
  return urls;
}

test('reads count date, center, and the visible leaders from the data server', async (t) => {
  const urls = mockDataServer(t, () => Response.json(TESTVILLE));

  const details = await fetchAudubonCircleDetails(' test ');

  assert.deepEqual(urls, [`${CBC_DATA_URL}/circles/TEST`]);
  assert.deepEqual(details, {
    code: 'TEST',
    name: 'Testville',
    stateProvince: 'MN',
    lat: 44.5,
    lng: -93.25,
    countDate: '2026-12-19',
    leaders: [
      { name: 'Pat Compiler', email: 'pat@example.com' },
      { name: 'Second Leader', email: 'second@example.com' },
    ],
    pageUrl: 'https://cbc.audubon.org/en/join/circles/TEST',
  });
});

test('a leader with no name is left out, and one with no email keeps the name', async (t) => {
  mockDataServer(t, () =>
    Response.json({ ...TESTVILLE, leaders: [{ fullName: ' ', email: 'x@example.com' }, { fullName: 'Pat Compiler', email: '' }, 'junk'] })
  );

  const details = await fetchAudubonCircleDetails('TEST');

  assert.deepEqual(details?.leaders, [{ name: 'Pat Compiler', email: null }]);
});

test('a malformed code sends no request', async (t) => {
  const urls = mockDataServer(t, () => Response.json(TESTVILLE));

  assert.equal(await fetchAudubonCircleDetails('M/../x'), null);
  assert.equal(urls.length, 0);
});

test('an unknown circle is null', async (t) => {
  mockDataServer(t, () => new Response(null, { status: 404 }));

  assert.equal(await fetchAudubonCircleDetails('ZZZZ'), null);
});

test('a failed request throws with its status', async (t) => {
  mockDataServer(t, () => new Response(null, { status: 502 }));

  await assert.rejects(fetchAudubonCircleDetails('TEST'), (err) => err instanceof AudubonRequestError && err.status === 502);
});

test('an answer for another circle is a failed request', async (t) => {
  mockDataServer(t, () => Response.json({ ...TESTVILLE, code: 'OTHR' }));

  await assert.rejects(fetchAudubonCircleDetails('TEST'), AudubonRequestError);
});

test('a network failure or timeout is unreachable, with the shared timeout', async (t) => {
  const timeout = t.mock.method(AbortSignal, 'timeout');
  mockDataServer(t, () => Promise.reject(new DOMException('timed out', 'TimeoutError')));

  await assert.rejects(fetchAudubonCircleDetails('TEST'), AudubonUnreachableError);
  assert.deepEqual(timeout.mock.calls.map((call) => call.arguments), [[FETCH_TIMEOUT_MS]]);
});

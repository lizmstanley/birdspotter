import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { CBC_DATA_URL } from '@birdspotter/birding-core/audubonCircleList.ts';
import {
  fetchOutline,
  OUTLINE_BODY_MAX_BYTES,
  OutlineFetchError,
  OutlineNotFoundError,
  OutlineStoreRateLimitedError,
  OutlineStoreReplyError,
  OutlineStoreRequestError,
  OutlineStoreUnreachableError,
  OutlineTooLargeError,
  storeOutline,
} from './outlineStore.ts';

const BODY = '{"t":"L","p":[[[-9330000,4490000,100,100]]]}';
const CODE = 'Ab3_-xY9zQ0';

interface Sent {
  readonly url: string;
  readonly init: RequestInit | undefined;
}

function mockServer(t: TestContext, answers: (() => Response)[]): Sent[] {
  const sent: Sent[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
    const answer = answers[sent.length];
    sent.push({ url, init });
    if (!answer) throw new Error('test: more requests than answers');
    return answer();
  });
  return sent;
}

test('storing posts the outline as JSON and returns the code', async (t) => {
  const sent = mockServer(t, [() => Response.json({ code: CODE }, { status: 201 })]);
  assert.equal(await storeOutline(BODY), CODE);
  assert.equal(sent[0].url, `${CBC_DATA_URL}/outlines`);
  assert.equal(sent[0].init?.method, 'POST');
  assert.equal(sent[0].init?.body, BODY);
  assert.deepEqual(sent[0].init?.headers, { 'Content-Type': 'application/json' });
});

test('an outline already stored returns its code', async (t) => {
  mockServer(t, [() => Response.json({ code: CODE }, { status: 200 })]);
  assert.equal(await storeOutline(BODY), CODE);
});

test('after a rate limit it waits as asked and tries once more', async (t) => {
  const sent = mockServer(t, [
    () => new Response(null, { status: 429, headers: { 'Retry-After': '0' } }),
    () => Response.json({ code: CODE }, { status: 201 }),
  ]);
  assert.equal(await storeOutline(BODY), CODE);
  assert.equal(sent.length, 2);
});

test('a second rate limit throws OutlineStoreRateLimitedError', async (t) => {
  const limited = () => new Response(null, { status: 429, headers: { 'Retry-After': '0' } });
  const sent = mockServer(t, [limited, limited]);
  await assert.rejects(storeOutline(BODY), OutlineStoreRateLimitedError);
  assert.equal(sent.length, 2);
});

test('an outline over the size cap is refused without a request', async (t) => {
  const sent = mockServer(t, []);
  await assert.rejects(
    storeOutline('x'.repeat(OUTLINE_BODY_MAX_BYTES + 1)),
    (err: unknown) => err instanceof OutlineTooLargeError && err.bytes === OUTLINE_BODY_MAX_BYTES + 1
  );
  assert.equal(sent.length, 0);
});

test('a refused outline throws OutlineStoreRequestError with the status', async (t) => {
  mockServer(t, [() => new Response('bad outline', { status: 400 })]);
  await assert.rejects(storeOutline(BODY), (err: unknown) => err instanceof OutlineStoreRequestError && err.status === 400);
});

test('an answer with no usable code throws OutlineStoreReplyError', async (t) => {
  for (const reply of [{ code: 'short' }, { code: 12345678901 }, {}]) {
    mockServer(t, [() => Response.json(reply)]);
    await assert.rejects(storeOutline(BODY), OutlineStoreReplyError);
    t.mock.restoreAll();
  }
  mockServer(t, [() => new Response('not json')]);
  await assert.rejects(storeOutline(BODY), OutlineStoreReplyError);
});

test('no connection throws OutlineStoreUnreachableError', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => {
    throw new TypeError('fetch failed');
  });
  await assert.rejects(storeOutline(BODY), OutlineStoreUnreachableError);
});

test('fetching reads the stored outline by its code', async (t) => {
  const sent = mockServer(t, [() => new Response(BODY, { headers: { 'Content-Type': 'application/json' } })]);
  assert.equal(await fetchOutline(CODE), BODY);
  assert.equal(sent[0].url, `${CBC_DATA_URL}/outlines/${CODE}`);
});

test('an unknown code throws OutlineNotFoundError', async (t) => {
  mockServer(t, [() => new Response(null, { status: 404 })]);
  await assert.rejects(fetchOutline(CODE), (err: unknown) => err instanceof OutlineNotFoundError && err.code === CODE);
});

test('a malformed code throws OutlineNotFoundError without a request', async (t) => {
  const sent = mockServer(t, []);
  await assert.rejects(fetchOutline('../circles'), OutlineNotFoundError);
  assert.equal(sent.length, 0);
});

test('a server failure throws OutlineFetchError with the status', async (t) => {
  mockServer(t, [() => new Response(null, { status: 503 })]);
  await assert.rejects(fetchOutline(CODE), (err: unknown) => err instanceof OutlineFetchError && err.status === 503);
});

test('no connection throws OutlineFetchError with no status', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => {
    throw new TypeError('fetch failed');
  });
  await assert.rejects(fetchOutline(CODE), (err: unknown) => err instanceof OutlineFetchError && err.status === null);
});

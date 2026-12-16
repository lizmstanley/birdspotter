import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync, strToU8 } from 'fflate';
import { CBC_DATA_URL } from '@birdspotter/birding-core/audubonCircleList.ts';
import { decodeAreaLink, encodeShortAreaLink, outlineBody } from '@birdspotter/cbc-manager/services/areaLink.ts';
import {
  DAMAGED_LINK_MESSAGE,
  fetchShortAreaLink,
  NEWER_LINK_MESSAGE,
  OUTLINE_FAILED_MESSAGE,
  OUTLINE_NOT_FOUND_MESSAGE,
  OUTLINE_UNREACHABLE_MESSAGE,
  payloadFromText,
  readAreaLinkText,
} from './areaLinkText.ts';
import { areaData, areaPayload, SCOUT_URL } from './testing/areaFixtures.ts';

function toBase64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64url');
}

test('reads the payload from a link pasted with surrounding words', () => {
  const payload = areaPayload();
  assert.equal(payloadFromText(`Here is your area:\n${SCOUT_URL}#${payload}\nThanks!`), payload);
});

test('reads the payload from a link wrapped in punctuation', () => {
  const payload = areaPayload();
  const link = `${SCOUT_URL}#${payload}`;
  for (const wrapped of [`${link}.`, `<${link}>`, `(${link})`, `"${link}"`]) {
    assert.equal(payloadFromText(`Your area: ${wrapped}`), payload, wrapped);
  }
});

test('reads the area link after a plain link to the app', () => {
  const payload = areaPayload();
  assert.equal(payloadFromText(`Install ${SCOUT_URL} then open ${SCOUT_URL}#${payload}`), payload);
});

test('reads a bare payload', () => {
  const payload = areaPayload();
  assert.equal(payloadFromText(`  ${payload}  `), payload);
});

test('finds no payload in a link without data after the hash', () => {
  assert.equal(payloadFromText(SCOUT_URL), null);
  assert.equal(payloadFromText(`${SCOUT_URL}#`), null);
});

test('finds no payload in ordinary words', () => {
  assert.equal(payloadFromText('see you Saturday'), null);
});

test('reads the area from a scanned link', () => {
  const read = readAreaLinkText(`${SCOUT_URL}#${areaPayload({ areaCode: '7' })}`);
  assert.equal(read.status, 'read');
  assert.equal(read.status === 'read' && read.data.areaCode, '7');
});

test('reports a damaged link', () => {
  const payload = areaPayload();
  const read = readAreaLinkText(`${SCOUT_URL}#${payload.slice(0, payload.length - 10)}`);
  assert.deepEqual(read, { status: 'failed', message: DAMAGED_LINK_MESSAGE });
});

test('reports a link with no area as damaged', () => {
  assert.deepEqual(readAreaLinkText('hello'), { status: 'failed', message: DAMAGED_LINK_MESSAGE });
});

test('reports a link from a newer format version', () => {
  const newer = toBase64Url(deflateSync(strToU8(JSON.stringify({ v: 99 }))));
  assert.deepEqual(readAreaLinkText(`${SCOUT_URL}#${newer}`), { status: 'failed', message: NEWER_LINK_MESSAGE });
});

const OUTLINE_CODE = 'Ab3_-xY9zQ0';
const SHORT_LINK = `${SCOUT_URL}#${encodeShortAreaLink(areaData({ note: 'Gate code 12' }), OUTLINE_CODE)}`;

function shortLink() {
  const read = readAreaLinkText(SHORT_LINK);
  assert.equal(read.status, 'short');
  if (read.status !== 'short') throw new Error('test: expected a short link');
  return read.link;
}

function mockOutline(t: TestContext, answer: () => Response): string[] {
  const urls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    urls.push(url);
    return answer();
  });
  return urls;
}

test('a short link reads as short, with its outline code', () => {
  assert.equal(shortLink().outlineCode, OUTLINE_CODE);
});

test('a short link fetches its outline and reads as the whole area, saved with the outline in it', async (t) => {
  const urls = mockOutline(t, () => new Response(outlineBody(areaData().outline)));
  const read = await fetchShortAreaLink(shortLink());
  assert.deepEqual(urls, [`${CBC_DATA_URL}/outlines/${OUTLINE_CODE}`]);
  assert.equal(read.status, 'read');
  if (read.status !== 'read') return;
  assert.deepEqual(read.data, areaData({ note: 'Gate code 12' }));
  assert.deepEqual(decodeAreaLink(read.payload), read.data);
});

const FETCH_FAILURES: readonly [string, () => Response, string][] = [
  ['an unknown code', () => new Response(null, { status: 404 }), OUTLINE_NOT_FOUND_MESSAGE],
  ['a server failure', () => new Response(null, { status: 503 }), `${OUTLINE_FAILED_MESSAGE} (HTTP 503)`],
  ['a stored outline that is not an outline', () => new Response('{"t":"X"}'), DAMAGED_LINK_MESSAGE],
];

for (const [name, answer, message] of FETCH_FAILURES) {
  test(`a short link whose fetch meets ${name} says so`, async (t) => {
    mockOutline(t, answer);
    assert.deepEqual(await fetchShortAreaLink(shortLink()), { status: 'failed', message });
  });
}

test('a short link with no signal says it needs one', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => {
    throw new TypeError('fetch failed');
  });
  assert.deepEqual(await fetchShortAreaLink(shortLink()), { status: 'failed', message: OUTLINE_UNREACHABLE_MESSAGE });
});

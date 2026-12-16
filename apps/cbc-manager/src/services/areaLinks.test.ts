import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import type { AreaBoundaryRow, AssignmentRow, SavedCircle } from '../db/types.ts';
import { CBC_DATA_URL } from '@birdspotter/birding-core/audubonCircleList.ts';
import { decodeAnyAreaLink, decodeAreaLink, withStoredOutline, type AreaLinkData } from './areaLink.ts';
import {
  areaLinkCsvRows,
  areaLinksPlainText,
  buildEveryAreaLink,
  fullLengthNote,
  hasLeaderPhone,
  makeAreaLink,
  NO_OUTLINE_MESSAGE,
  withoutPhones,
  type AreaLinkEntry,
  type AreaLinkResult,
} from './areaLinks.ts';
import { OutlineStoreUnreachableError, OutlineTooLargeError } from './outlineStore.ts';
import { buildAreaLinkData } from './areaShare.ts';
import { CBC_SCOUT_URL } from './shareApp.ts';

const CIRCLE: SavedCircle = {
  code: 'MNMI',
  name: 'Minneapolis North',
  state_province: 'MN',
  center_lat: 44.95,
  center_lng: -93.25,
  radius_miles: 7.5,
  is_favorite: false,
  is_active: true,
  results_email: 'results@example.test',
  effort_share: 'email',
  effort_form_url: null,
  count_date: null,
  audubon_url: null,
  current_year: 2026,
};

const RING = [
  [-93.3, 44.9],
  [-93.2, 44.9],
  [-93.2, 45.0],
  [-93.3, 45.0],
  [-93.3, 44.9],
];

const LINK_DATA: AreaLinkData = {
  circleCode: 'MNMI',
  circleName: 'Minneapolis North',
  circleCenter: [-93.25, 44.95],
  areaCode: '12',
  outline: { type: 'Polygon', coordinates: [RING] },
  leaders: [{ name: 'Pat Leader', phone: '612-555-0100', email: 'pat@example.test' }],
};

function boundary(code: string, label: string | null): AreaBoundaryRow {
  return { circle_code: 'MNMI', code, label, boundary_geojson: { type: 'Polygon', coordinates: [RING] } };
}

function assignment(overrides: Partial<AssignmentRow>): AssignmentRow {
  return {
    circle_code: 'MNMI',
    participation_id: 1,
    person_id: 1,
    area: '12',
    cities: 'Richfield',
    full_name: 'Counter',
    email: 'counter@example.test',
    rsvp_status: 'confirmed',
    counter_type: 'field',
    is_area_leader: false,
    companions: null,
    active_notes: '',
    first_year_participated: 2010,
    seasons_counted: 5,
    phone: null,
    availability: null,
    available_from: null,
    available_to: null,
    travel_preference: null,
    linked_companions: [],
    ...overrides,
  };
}

/** A stand-in for the CBC data server's outline store: one code per distinct body, in the order first stored. */
function fakeStore() {
  const bodies: string[] = [];
  const calls: string[] = [];
  const store = async (body: string): Promise<string> => {
    calls.push(body);
    if (!bodies.includes(body)) bodies.push(body);
    return `outline${String(bodies.indexOf(body)).padStart(4, '0')}`;
  };
  const bodyOf = (code: string): string => bodies[Number(code.slice('outline'.length))];
  return { store, calls, bodyOf };
}

function failingStore(err: Error) {
  const calls: string[] = [];
  const store = async (body: string): Promise<string> => {
    calls.push(body);
    throw err;
  };
  return { store, calls };
}

type FakeStore = ReturnType<typeof fakeStore>;

function okLink(result: AreaLinkResult) {
  assert.equal(result.status, 'ok');
  if (result.status !== 'ok') throw new Error('test: expected a link');
  return result;
}

/** Opens a link as CBC Scout does, reading a short link's outline from the fake store. */
function openLink(result: AreaLinkResult, fake: FakeStore): AreaLinkData {
  const decoded = decodeAnyAreaLink(new URL(okLink(result).link.url).hash.slice(1));
  if (decoded.kind === 'full') return decoded.data;
  return withStoredOutline(decoded.link.fields, fake.bodyOf(decoded.link.outlineCode));
}

function decodedLink(entry: AreaLinkEntry, fake: FakeStore): AreaLinkData {
  return openLink(entry.result, fake);
}

function errorMessage(result: AreaLinkEntry['result']): string {
  assert.equal(result.status, 'error');
  return result.status === 'error' ? result.message : '';
}

/** Text that deflate cannot shrink much, from a fixed-seed generator so the test is repeatable. */
function incompressibleText(length: number): string {
  let seed = 12345;
  let text = '';
  for (let i = 0; i < length; i++) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    text += String.fromCharCode(33 + (seed % 94));
  }
  return text;
}

test('a short link opens CBC Scout with the outline code after #, and opens to the same area', async () => {
  const fake = fakeStore();
  const result = okLink(await makeAreaLink(LINK_DATA, fake.store));
  assert.ok(result.link.url.startsWith(`${CBC_SCOUT_URL}#`));
  assert.equal(result.fullLengthReason, undefined);
  const decoded = decodeAnyAreaLink(new URL(result.link.url).hash.slice(1));
  assert.equal(decoded.kind, 'short');
  assert.deepEqual(openLink(result, fake), LINK_DATA);
});

test('only the outline is stored: no leader, note, or email reaches the store', async () => {
  const fake = fakeStore();
  await makeAreaLink({ ...LINK_DATA, note: 'Meet at the lot.', resultsEmail: 'results@example.test' }, fake.store);
  assert.equal(fake.calls.length, 1);
  assert.deepEqual(Object.keys(JSON.parse(fake.calls[0]) as object), ['t', 'p']);
  assert.doesNotMatch(fake.calls[0], /Pat|612|example|Meet/);
});

test('a short link is far shorter than the full-length link', async () => {
  const jitter = [...incompressibleText(500)].map((char) => char.charCodeAt(0) - 33);
  const detailed = {
    ...LINK_DATA,
    outline: {
      type: 'Polygon' as const,
      coordinates: [
        [
          ...Array.from({ length: 500 }, (_, i) => [-93.3 + i * 0.0002, 44.9 + jitter[i] * 0.001]),
          [-93.3, 44.9],
        ],
      ],
    },
  };
  const short = okLink(await makeAreaLink(detailed, fakeStore().store));
  const full = okLink(await makeAreaLink(detailed, failingStore(new OutlineStoreUnreachableError()).store));
  assert.ok(short.link.bytes < 300, `short link is ${short.link.bytes} bytes`);
  assert.ok(full.link.bytes > 1000, `full link is ${full.link.bytes} bytes`);
});

test('when storing fails, the link carries the whole outline and says why', async () => {
  const failing = failingStore(new OutlineStoreUnreachableError());
  const result = okLink(await makeAreaLink(LINK_DATA, failing.store));
  assert.equal(result.fullLengthReason, 'there is no connection');
  assert.deepEqual(decodeAreaLink(new URL(result.link.url).hash.slice(1)), LINK_DATA);
});

test('the default store sends the outline to the CBC data server and reads its code', async (t: TestContext) => {
  const requests: { url: string; init: RequestInit | undefined }[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
    requests.push({ url, init });
    return Response.json({ code: 'AbCdEfGhIj_' }, { status: 201 });
  });
  const data = { ...LINK_DATA, outline: { type: 'LineString' as const, coordinates: [[-93.31, 44.91], [-93.21, 44.95]] } };
  const result = okLink(await makeAreaLink(data));
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, `${CBC_DATA_URL}/outlines`);
  assert.equal(requests[0].init?.method, 'POST');
  const decoded = decodeAnyAreaLink(new URL(result.link.url).hash.slice(1));
  assert.equal(decoded.kind === 'short' ? decoded.link.outlineCode : null, 'AbCdEfGhIj_');

  // Making the link again, as a phone choice does, stores nothing new.
  await makeAreaLink(withoutPhones(data));
  assert.equal(requests.length, 1);
});

test('two builds at once store a new outline once, and a failed store is tried again later', async (t: TestContext) => {
  let requestCount = 0;
  let isServerUp = false;
  t.mock.method(globalThis, 'fetch', async () => {
    requestCount += 1;
    if (!isServerUp) return new Response(null, { status: 503 });
    return Response.json({ code: 'ZyXwVuTsRq0' }, { status: 201 });
  });
  const data = { ...LINK_DATA, outline: { type: 'LineString' as const, coordinates: [[-93.41, 44.81], [-93.31, 44.85]] } };
  const [first, second] = await Promise.all([makeAreaLink(data), makeAreaLink(data)]);
  assert.equal(requestCount, 1);
  assert.equal(okLink(first).fullLengthReason, 'the outline could not be stored (HTTP 503)');
  assert.equal(okLink(second).fullLengthReason, 'the outline could not be stored (HTTP 503)');

  isServerUp = true;
  assert.equal(okLink(await makeAreaLink(data)).fullLengthReason, undefined);
  assert.equal(requestCount, 2);
});

test('an outline too detailed for a link says so', async () => {
  const huge = { ...LINK_DATA, circleName: incompressibleText(3000) };
  assert.equal(
    errorMessage(await makeAreaLink(huge, fakeStore().store)),
    'This outline is too detailed to fit in a link, even simplified.'
  );
});

test('a note over the limit names its length and the limit', async () => {
  assert.equal(
    errorMessage(await makeAreaLink({ ...LINK_DATA, note: 'n'.repeat(301) }, fakeStore().store)),
    'The note for counters is 301 characters. Shorten it to 300 or fewer to share the area.'
  );
});

test('any other link failure is described', async () => {
  const result = await makeAreaLink({ ...LINK_DATA, resultsEmail: 'a@example.test; b@example.test' }, fakeStore().store);
  assert.match(errorMessage(result), /^Could not make the link: /);
});

test('leaving out phones keeps each leader name and email', () => {
  const data = {
    ...LINK_DATA,
    leaders: [
      { name: 'Pat', phone: '612-555-0100', email: 'pat@example.test' },
      { name: 'Sam', phone: '612-555-0101' },
      { name: 'Lee' },
    ],
  };
  assert.deepEqual(withoutPhones(data).leaders, [{ name: 'Pat', email: 'pat@example.test' }, { name: 'Sam' }, { name: 'Lee' }]);
  assert.deepEqual(withoutPhones(data).outline, data.outline);
});

const BOUNDARIES = [boundary('12', '12 - Richfield'), boundary('13', null)];
const ASSIGNMENTS = [
  assignment({ full_name: 'Pat Leader', is_area_leader: true, phone: '612-555-0100', email: 'pat@example.test' }),
  assignment({ full_name: 'Not A Leader', phone: '612-555-0199' }),
];
const AREAS = [
  { code: '13', counter_note: null },
  { code: '12', counter_note: 'Meet at the nature center lot.' },
  { code: '14', counter_note: null },
];

function everyLink(isPhoneLeftOut: boolean, fake: FakeStore, areas = AREAS, boundaries = BOUNDARIES) {
  return buildEveryAreaLink(CIRCLE, boundaries, ASSIGNMENTS, areas, isPhoneLeftOut, () => {}, fake.store);
}

test('every area gets an entry, in page order, named by its outline label or its display name', async () => {
  const entries = await everyLink(false, fakeStore());
  assert.deepEqual(
    entries.map(({ areaCode, areaName }) => [areaCode, areaName]),
    [
      ['13', 'Area 13'],
      ['12', '12 - Richfield'],
      ['14', 'Area 14'],
    ]
  );
});

test('each link is the one Share Area makes for that area', async () => {
  const fake = fakeStore();
  const [, entry] = await everyLink(false, fake);
  const shareData = buildAreaLinkData(CIRCLE, BOUNDARIES, ASSIGNMENTS, '12', 'Meet at the nature center lot.');
  assert.ok(shareData);
  assert.deepEqual(entry.result, await makeAreaLink(shareData, fake.store));
  const decoded = decodedLink(entry, fake);
  assert.equal(decoded.note, 'Meet at the nature center lot.');
  assert.equal(decoded.resultsEmail, 'results@example.test');
  assert.deepEqual(decoded.leaders, [{ name: 'Pat Leader', phone: '612-555-0100', email: 'pat@example.test' }]);
});

test('identical outlines share one code', async () => {
  const fake = fakeStore();
  const entries = await everyLink(true, fake);
  const codes = entries.flatMap(({ result }) => {
    if (result.status !== 'ok') return [];
    const decoded = decodeAnyAreaLink(new URL(result.link.url).hash.slice(1));
    return decoded.kind === 'short' ? [decoded.link.outlineCode] : [];
  });
  assert.equal(codes.length, 2);
  assert.equal(codes[0], codes[1]);
});

test('areas are stored one at a time, with progress after each', async () => {
  const fake = fakeStore();
  let inFlight = 0;
  let mostInFlight = 0;
  const store = async (body: string): Promise<string> => {
    inFlight += 1;
    mostInFlight = Math.max(mostInFlight, inFlight);
    await new Promise((resolve) => setTimeout(resolve, 1));
    inFlight -= 1;
    return fake.store(body);
  };
  const progress: number[] = [];
  const shifted: AreaBoundaryRow = {
    ...boundary('13', null),
    boundary_geojson: { type: 'Polygon', coordinates: [RING.map(([lng, lat]) => [lng + 0.1, lat])] },
  };
  const twoOutlines = [boundary('12', null), shifted];
  await buildEveryAreaLink(CIRCLE, twoOutlines, ASSIGNMENTS, AREAS, true, (count) => progress.push(count), store);
  assert.deepEqual(progress, [1, 2, 3]);
  assert.equal(mostInFlight, 1);
  assert.equal(fake.calls.length, 2);
});

test('after the store cannot be reached, the other areas get full-length links without trying again', async () => {
  const failing = failingStore(new OutlineStoreUnreachableError());
  const entries = await buildEveryAreaLink(CIRCLE, BOUNDARIES, ASSIGNMENTS, AREAS, true, () => {}, failing.store);
  assert.equal(failing.calls.length, 1);
  assert.equal(okLink(entries[0].result).fullLengthReason, 'there is no connection');
  assert.equal(okLink(entries[1].result).fullLengthReason, 'there is no connection');
  assert.equal(
    fullLengthNote(entries),
    '2 links are full length, because the outline could not be saved for a short link: there is no connection. Full-length links still work.'
  );
});

test('an outline too large to store does not stop the others being stored', async () => {
  const failing = failingStore(new OutlineTooLargeError(20_000));
  await buildEveryAreaLink(CIRCLE, BOUNDARIES, ASSIGNMENTS, AREAS, true, () => {}, failing.store);
  assert.equal(failing.calls.length, 2);
});

test('no note is written when every link is short', async () => {
  assert.equal(fullLengthNote(await everyLink(true, fakeStore())), null);
});

test('leaving out phones drops them from every link', async () => {
  const fake = fakeStore();
  const [, entry] = await everyLink(true, fake);
  assert.deepEqual(decodedLink(entry, fake).leaders, [{ name: 'Pat Leader', email: 'pat@example.test' }]);
});

test('an area with no outline is listed with the reason, and the others still get links', async () => {
  const entries = await everyLink(true, fakeStore());
  assert.equal(errorMessage(entries[2].result), NO_OUTLINE_MESSAGE);
  assert.equal(entries[0].result.status, 'ok');
  assert.equal(entries[1].result.status, 'ok');
});

test('an area whose note is too long is listed with the reason', async () => {
  const [entry] = await everyLink(true, fakeStore(), [{ code: '12', counter_note: 'n'.repeat(301) }]);
  assert.match(errorMessage(entry.result), /^The note for counters is 301 characters/);
});

test('the CSV has one row per area with a link', async () => {
  const entries = await everyLink(true, fakeStore());
  const rows = areaLinkCsvRows(entries);
  assert.deepEqual(
    rows.map((row) => [row['Area Code'], row['Area Name']]),
    [
      ['13', 'Area 13'],
      ['12', '12 - Richfield'],
    ]
  );
  assert.equal(rows[1].Link, okLink(entries[1].result).link.url);
});

test('the copied text has one name and link line per area with a link', async () => {
  const entries = await everyLink(true, fakeStore());
  const urls = entries.map((entry) => (entry.result.status === 'ok' ? entry.result.link.url : null));
  assert.equal(areaLinksPlainText(entries), `Area 13: ${urls[0]}\n12 - Richfield: ${urls[1]}`);
});

test('the copied text is empty when no area has a link', async () => {
  const entries = await everyLink(true, fakeStore(), AREAS, []);
  assert.equal(areaLinksPlainText(entries), '');
});

test('a leader phone counts only on an area leader with an area', () => {
  assert.equal(hasLeaderPhone(ASSIGNMENTS), true);
  assert.equal(hasLeaderPhone([assignment({ phone: '612-555-0199' })]), false);
  assert.equal(hasLeaderPhone([assignment({ is_area_leader: true, phone: '  ' })]), false);
  assert.equal(hasLeaderPhone([assignment({ is_area_leader: true, phone: '612-555-0100', area: null })]), false);
  assert.equal(hasLeaderPhone([]), false);
});

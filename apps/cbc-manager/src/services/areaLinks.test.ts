import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AreaBoundaryRow, AssignmentRow, SavedCircle } from '../db/types.ts';
import { decodeAreaLink, type AreaLinkData } from './areaLink.ts';
import {
  areaLinkCsvRows,
  areaLinksPlainText,
  buildEveryAreaLink,
  hasLeaderPhone,
  makeAreaLink,
  NO_OUTLINE_MESSAGE,
  withoutPhones,
  type AreaLinkEntry,
} from './areaLinks.ts';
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

function decodedLink(entry: AreaLinkEntry): AreaLinkData {
  assert.equal(entry.result.status, 'ok');
  if (entry.result.status !== 'ok') throw new Error('test: expected a link');
  return decodeAreaLink(new URL(entry.result.link.url).hash.slice(1));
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

test('a link that fits opens CBC Scout with the area data after #', () => {
  const result = makeAreaLink(LINK_DATA);
  assert.equal(result.status, 'ok');
  if (result.status !== 'ok') return;
  assert.ok(result.link.url.startsWith(`${CBC_SCOUT_URL}#`));
  assert.deepEqual(decodeAreaLink(new URL(result.link.url).hash.slice(1)), LINK_DATA);
});

test('an outline too detailed for a link says so', () => {
  const huge = { ...LINK_DATA, circleName: incompressibleText(3000) };
  assert.equal(errorMessage(makeAreaLink(huge)), 'This outline is too detailed to fit in a link, even simplified.');
});

test('a note over the limit names its length and the limit', () => {
  assert.equal(
    errorMessage(makeAreaLink({ ...LINK_DATA, note: 'n'.repeat(301) })),
    'The note for counters is 301 characters. Shorten it to 300 or fewer to share the area.'
  );
});

test('any other link failure is described', () => {
  assert.match(errorMessage(makeAreaLink({ ...LINK_DATA, resultsEmail: 'a@example.test; b@example.test' })), /^Could not make the link: /);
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

test('every area gets an entry, in page order, named by its outline label or its display name', () => {
  const entries = buildEveryAreaLink(CIRCLE, BOUNDARIES, ASSIGNMENTS, AREAS, false);
  assert.deepEqual(
    entries.map(({ areaCode, areaName }) => [areaCode, areaName]),
    [
      ['13', 'Area 13'],
      ['12', '12 - Richfield'],
      ['14', 'Area 14'],
    ]
  );
});

test('each link is the one Share Area makes for that area', () => {
  const [, entry] = buildEveryAreaLink(CIRCLE, BOUNDARIES, ASSIGNMENTS, AREAS, false);
  const shareData = buildAreaLinkData(CIRCLE, BOUNDARIES, ASSIGNMENTS, '12', 'Meet at the nature center lot.');
  assert.ok(shareData);
  assert.deepEqual(entry.result, makeAreaLink(shareData));
  const decoded = decodedLink(entry);
  assert.equal(decoded.note, 'Meet at the nature center lot.');
  assert.equal(decoded.resultsEmail, 'results@example.test');
  assert.deepEqual(decoded.leaders, [{ name: 'Pat Leader', phone: '612-555-0100', email: 'pat@example.test' }]);
});

test('leaving out phones drops them from every link', () => {
  const [, entry] = buildEveryAreaLink(CIRCLE, BOUNDARIES, ASSIGNMENTS, AREAS, true);
  assert.deepEqual(decodedLink(entry).leaders, [{ name: 'Pat Leader', email: 'pat@example.test' }]);
});

test('an area with no outline is listed with the reason, and the others still get links', () => {
  const entries = buildEveryAreaLink(CIRCLE, BOUNDARIES, ASSIGNMENTS, AREAS, true);
  assert.equal(errorMessage(entries[2].result), NO_OUTLINE_MESSAGE);
  assert.equal(entries[0].result.status, 'ok');
  assert.equal(entries[1].result.status, 'ok');
});

test('an area whose note is too long is listed with the reason', () => {
  const [entry] = buildEveryAreaLink(CIRCLE, BOUNDARIES, ASSIGNMENTS, [{ code: '12', counter_note: 'n'.repeat(301) }], true);
  assert.match(errorMessage(entry.result), /^The note for counters is 301 characters/);
});

test('the CSV has one row per area with a link', () => {
  const entries = buildEveryAreaLink(CIRCLE, BOUNDARIES, ASSIGNMENTS, AREAS, true);
  const rows = areaLinkCsvRows(entries);
  assert.deepEqual(
    rows.map((row) => [row['Area Code'], row['Area Name']]),
    [
      ['13', 'Area 13'],
      ['12', '12 - Richfield'],
    ]
  );
  assert.equal(rows[1].Link, entries[1].result.status === 'ok' ? entries[1].result.link.url : '');
});

test('the copied text has one name and link line per area with a link', () => {
  const entries = buildEveryAreaLink(CIRCLE, BOUNDARIES, ASSIGNMENTS, AREAS, true);
  const urls = entries.map((entry) => (entry.result.status === 'ok' ? entry.result.link.url : null));
  assert.equal(areaLinksPlainText(entries), `Area 13: ${urls[0]}\n12 - Richfield: ${urls[1]}`);
});

test('the copied text is empty when no area has a link', () => {
  const entries = buildEveryAreaLink(CIRCLE, [], ASSIGNMENTS, AREAS, true);
  assert.equal(areaLinksPlainText(entries), '');
});

test('a leader phone counts only on an area leader with an area', () => {
  assert.equal(hasLeaderPhone(ASSIGNMENTS), true);
  assert.equal(hasLeaderPhone([assignment({ phone: '612-555-0199' })]), false);
  assert.equal(hasLeaderPhone([assignment({ is_area_leader: true, phone: '  ' })]), false);
  assert.equal(hasLeaderPhone([assignment({ is_area_leader: true, phone: '612-555-0100', area: null })]), false);
  assert.equal(hasLeaderPhone([]), false);
});

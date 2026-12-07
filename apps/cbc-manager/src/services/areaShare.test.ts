import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AreaBoundaryRow, AssignmentRow, SavedCircle } from '../db/types.ts';
import { buildAreaLinkData, circleEffortShare, circleResultsEmail } from './areaShare.ts';

const CIRCLE: SavedCircle = {
  code: 'MNMI',
  name: 'Minneapolis North',
  state_province: 'MN',
  center_lat: 44.95,
  center_lng: -93.25,
  radius_miles: 7.5,
  is_favorite: false,
  is_active: true,
  results_email: null,
  effort_share: 'email',
  effort_form_url: null,
  count_date: null,
  audubon_url: null,
  current_year: 2026,
};

const RING = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
  [0, 0],
];

function boundary(code: string, label: string | null, type: AreaBoundaryRow['boundary_geojson']['type'] = 'Polygon'): AreaBoundaryRow {
  const coordinates = type === 'Point' ? [0, 0] : [RING];
  return { circle_code: 'MNMI', code, label, boundary_geojson: { type, coordinates } };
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
    companions: 'Two friends',
    active_notes: 'Has a key to the gate',
    first_year_participated: 2010,
    seasons_counted: 5,
    phone: '612-555-0199',
    availability: null,
    available_from: null,
    available_to: null,
    travel_preference: null,
    linked_companions: [],
    ...overrides,
  };
}

const BOUNDARIES = [boundary('Full CBC circle', 'Full CBC circle'), boundary('12', '12 - Richfield'), boundary('13', null)];

test('the link data holds the circle, the area outline, and only area leaders of this area', () => {
  const assignments = [
    assignment({ full_name: ' Pat Leader ', is_area_leader: true, phone: '612-555-0100', email: 'pat@example.test' }),
    assignment({ full_name: 'Sam Second', is_area_leader: true, phone: '  ', email: null, area: '12' }),
    assignment({ full_name: 'Not A Leader' }),
    assignment({ full_name: 'Other Area Leader', is_area_leader: true, area: '13' }),
  ];
  const circle = { ...CIRCLE, results_email: 'results@example.test' };
  assert.deepEqual(buildAreaLinkData(circle, BOUNDARIES, assignments, '12', 'Meet at the\nnature center lot. '), {
    circleCode: 'MNMI',
    circleName: 'Minneapolis North',
    circleCenter: [-93.25, 44.95],
    areaCode: '12',
    areaLabel: '12 - Richfield',
    outline: { type: 'Polygon', coordinates: [RING] },
    leaders: [{ name: 'Pat Leader', phone: '612-555-0100', email: 'pat@example.test' }, { name: 'Sam Second' }],
    note: 'Meet at the\nnature center lot.',
    resultsEmail: 'results@example.test',
  });
});

test('the results email is trimmed', () => {
  const circle = { ...CIRCLE, results_email: ' results@example.test ' };
  assert.equal(buildAreaLinkData(circle, BOUNDARIES, [], '12', null)?.resultsEmail, 'results@example.test');
});

test('a blank or missing results email leaves the link with none', () => {
  assert.equal(circleResultsEmail({ results_email: '  ' }), undefined);
  const data = buildAreaLinkData(CIRCLE, BOUNDARIES, [], '12', null);
  assert.equal(data && 'resultsEmail' in data, false);
});

test('a results email that is not one plain address is left out of the link data', () => {
  assert.equal(circleResultsEmail({ results_email: 'chris@example.test; sam@example.test' }), undefined);
});

const FORM_URL = 'https://forms.example.test/f?a={area}';

test('the link data carries a form or no-share choice, and leaves out email', () => {
  const formCircle = { ...CIRCLE, effort_share: 'form' as const, effort_form_url: FORM_URL };
  assert.deepEqual(buildAreaLinkData(formCircle, BOUNDARIES, [], '12', null)?.effortShare, { kind: 'form', url: FORM_URL });
  assert.deepEqual(circleEffortShare({ effort_share: 'none', effort_form_url: FORM_URL }), { kind: 'none' });
  assert.equal(circleEffortShare({ effort_share: 'email', effort_form_url: FORM_URL }), undefined);
  const data = buildAreaLinkData(CIRCLE, BOUNDARIES, [], '12', null);
  assert.equal(data && 'effortShare' in data, false);
});

test('a saved form address the link would refuse reads as email', () => {
  assert.equal(circleEffortShare({ effort_share: 'form', effort_form_url: 'http://forms.example.test/f' }), undefined);
  assert.equal(circleEffortShare({ effort_share: 'form', effort_form_url: null }), undefined);
});

test('a blank note is left out of the link data', () => {
  for (const note of [null, '', ' \n ']) {
    const data = buildAreaLinkData(CIRCLE, BOUNDARIES, [], '12', note);
    assert.equal(data && 'note' in data, false);
  }
});

test('the area code matches outlines and leaders regardless of case', () => {
  const data = buildAreaLinkData(
    CIRCLE,
    [boundary('4N', null)],
    [assignment({ area: '4n', is_area_leader: true, full_name: 'Lee' })],
    '4n',
    null
  );
  assert.equal(data?.areaCode, '4N');
  assert.deepEqual(data?.leaders.map((l) => l.name), ['Lee']);
  assert.equal(data && 'areaLabel' in data, false);
});

test('an area without a polygon or line outline has no link data', () => {
  assert.equal(buildAreaLinkData(CIRCLE, BOUNDARIES, [], '99', null), null);
  assert.equal(buildAreaLinkData(CIRCLE, [boundary('12', null, 'Point')], [], '12', null), null);
});

test('the outer circle outline is never shared as an area', () => {
  assert.equal(buildAreaLinkData(CIRCLE, BOUNDARIES, [], 'Full CBC circle', null), null);
});

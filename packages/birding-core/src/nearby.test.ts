import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  bearingDegrees,
  compassPoint,
  directionTo,
  distanceMiles,
  formatDistance,
  groupSightings,
  isRecentSightingsHidden,
  latestAtEachPlace,
  matchingSpecies,
  NEARBY_RADIUS_MILES,
  nearbyQuery,
  noRecentSightingsText,
  onlySpecies,
  recentlyVisitedInside,
  measureFrom,
  sightingOrder,
  sortNearby,
  sortReports,
  sortSightings,
  speciesChoices,
  speciesSearchKey,
  withNewestInside,
  type NearbyQuery,
  type RegionTest,
  type SightingOrder,
  type SightingGroups,
} from './nearby.ts';

const isInRegion: RegionTest = ({ lng, lat }) => lng >= -93.3 && lng <= -93.2 && lat >= 44.9 && lat <= 45;
const MILES_PER_DEGREE_LATITUDE = 69.09;

test('one degree of latitude is about 69 miles, and one of longitude shrinks away from the equator', () => {
  assert.ok(Math.abs(distanceMiles([0, 0], [0, 1]) - MILES_PER_DEGREE_LATITUDE) < 0.01);
  const atMinneapolis = distanceMiles([-93, 45], [-92, 45]);
  assert.ok(Math.abs(atMinneapolis - MILES_PER_DEGREE_LATITUDE * Math.cos(Math.PI / 4)) < 0.1);
});

test('shows one decimal under 10 miles and whole miles from 10 up', () => {
  assert.equal(formatDistance(0.04, 'mi'), '0.0 mi');
  assert.equal(formatDistance(2.36, 'mi'), '2.4 mi');
  assert.equal(formatDistance(9.94, 'mi'), '9.9 mi');
  assert.equal(formatDistance(9.96, 'mi'), '10 mi');
  assert.equal(formatDistance(10, 'mi'), '10 mi');
  assert.equal(formatDistance(12.6, 'mi'), '13 mi');
});

test('in kilometers, converts first, then shows one decimal under 10 km and whole kilometers from 10 up', () => {
  assert.equal(formatDistance(1, 'km'), '1.6 km');
  assert.equal(formatDistance(6.2, 'km'), '10 km');
  assert.equal(formatDistance(6.1, 'km'), '9.8 km');
  assert.equal(formatDistance(25, 'km'), '40 km');
});

const here: [number, number] = [-93.25, 45.02];
const nearOutside = { name: 'just north, outside the region', lng: -93.25, lat: 45.03 };
const farInside = { name: 'south edge of the region', lng: -93.25, lat: 44.91 };
const midInside = { name: 'middle of the region', lng: -93.25, lat: 44.95 };

test('lists places in the region first, then the rest, each nearest first', () => {
  const rows = sortNearby([farInside, nearOutside, midInside], here, isInRegion);

  assert.deepEqual(
    rows.map((row) => [row.item.name, row.isInRegion]),
    [
      ['middle of the region', true],
      ['south edge of the region', true],
      ['just north, outside the region', false],
    ]
  );
  assert.ok(Math.abs((rows[2].miles ?? NaN) - MILES_PER_DEGREE_LATITUDE * 0.01) < 0.01);
});

test('with no region, lists places by distance alone', () => {
  const rows = sortNearby([farInside, nearOutside, midInside], here, null);

  assert.deepEqual(
    rows.map((row) => row.item.name),
    ['just north, outside the region', 'middle of the region', 'south edge of the region']
  );
  assert.ok(rows.every((row) => !row.isInRegion));
});

test('with no position, lists places in the region first, each group in the order given, with no distance or direction', () => {
  const rows = sortNearby([nearOutside, farInside, midInside], null, isInRegion);

  assert.deepEqual(
    rows.map((row) => [row.item.name, row.isInRegion, row.miles, row.direction]),
    [
      ['south edge of the region', true, null, null],
      ['middle of the region', true, null, null],
      ['just north, outside the region', false, null, null],
    ]
  );
});

test('measures a place from a position, and measures nothing with no position', () => {
  const measured = measureFrom(here, midInside);

  assert.ok(Math.abs((measured.miles ?? NaN) - MILES_PER_DEGREE_LATITUDE * 0.07) < 0.01);
  assert.equal(measured.direction, 'S');
  assert.deepEqual(measureFrom(null, midInside), { miles: null, direction: null });
});

const reportAt = (name: string, lat: number, obsDt: string) => ({ name, lng: -93.25, lat, obsDt });

test('with no position, lists reports in the region first, each group newest first, including a date with no time', () => {
  const rows = sortReports(
    [
      reportAt('old inside', 44.95, '2026-11-18 09:00'),
      reportAt('new outside', 45.03, '2026-11-21 08:00'),
      reportAt('dated inside', 44.92, '2026-11-20'),
      reportAt('new inside', 44.91, '2026-11-20 07:30'),
    ],
    null,
    isInRegion
  );

  assert.deepEqual(
    rows.map((row) => [row.item.name, row.miles]),
    [
      ['new inside', null],
      ['dated inside', null],
      ['old inside', null],
      ['new outside', null],
    ]
  );
});

test('with a position, lists reports nearest first whatever their age', () => {
  const rows = sortReports(
    [reportAt('new far', 44.91, '2026-11-21 08:00'), reportAt('old near', 45.01, '2026-11-18 09:00')],
    here,
    null
  );

  assert.deepEqual(
    rows.map((row) => row.item.name),
    ['old near', 'new far']
  );
});

test('with no position, keeps the newest notable report of each species', () => {
  const report = (speciesCode: string, name: string, obsDt: string) => ({ speciesCode, name, lng: -93.25, lat: 44.95, obsDt });
  const notable = sortReports(
    [report('snoowl', 'owl older', '2026-11-19 08:00'), report('snoowl', 'owl newest', '2026-11-21 08:00')],
    null,
    null
  );

  assert.deepEqual(
    groupSightings([], notable).notable.map((row) => row.item.name),
    ['owl newest']
  );
});

test('each species shows once: its first notable report, and no regular row', () => {
  const report = (speciesCode: string, name: string, lat: number) => ({ speciesCode, name, lng: -93.25, lat });
  const notable = sortNearby(
    [report('snoowl', 'owl far', 44.91), report('snoowl', 'owl near', 44.95), report('gyrfal', 'falcon', 45.03)],
    here,
    isInRegion
  );
  const regular = sortNearby(
    [report('bkcchi', 'chickadee', 44.95), report('snoowl', 'owl latest', 44.92), report('gyrfal', 'falcon latest', 45)],
    here,
    null
  );

  const groups = groupSightings(regular, notable);

  assert.deepEqual(
    groups.notable.map((row) => row.item.name),
    ['owl near', 'falcon']
  );
  assert.deepEqual(
    groups.regular.map((row) => row.item.name),
    ['chickadee']
  );
});

test('with no notable reports, every regular row stays', () => {
  const regular = sortNearby([{ speciesCode: 'bkcchi', lng: -93.25, lat: 44.95 }], here, null);

  assert.deepEqual(groupSightings(regular, []), { notable: [], regular });
});

test('keeps one report for each place, the latest there, including a date with no time', () => {
  const reports = [
    { locId: 'L1', obsDt: '2026-11-20 08:15', subId: 'S1' },
    { locId: 'L2', obsDt: '2026-11-19', subId: 'S2' },
    { locId: 'L1', obsDt: '2026-11-21 07:00', subId: 'S3' },
    { locId: 'L2', obsDt: '2026-11-19 16:30', subId: 'S4' },
    { locId: 'L1', obsDt: '2026-11-21', subId: 'S5' },
  ];
  assert.deepEqual(
    latestAtEachPlace(reports).map((report) => report.subId),
    ['S3', 'S4']
  );
});

test('a search key ignores case, spaces, and punctuation', () => {
  assert.equal(speciesSearchKey(" Red-breasted  Cooper's 2 "), 'redbreastedcoopers2');
  assert.equal(speciesSearchKey(" -' "), '');
  assert.equal(speciesSearchKey("Rüppell's Warbler"), speciesSearchKey('ruppells warbler'));
});

const speciesReport = (speciesCode: string, comName: string, lat: number) => ({ speciesCode, comName, lng: -93.25, lat });
const speciesGroups = groupSightings(
  sortNearby(
    [
      speciesReport('rebnut', 'Red-breasted Nuthatch', 44.92),
      speciesReport('coohaw', "Cooper's Hawk", 44.94),
      speciesReport('rethaw', 'Red-tailed Hawk', 44.97),
      speciesReport('whbnut', 'White-breasted Nuthatch', 44.93),
    ],
    here,
    null
  ),
  sortNearby([speciesReport('pygnut', 'Pygmy Nuthatch', 44.96)], here, null)
);

test('the species choices are the species in both lists, by name', () => {
  assert.deepEqual(
    speciesChoices(speciesGroups).map((choice) => choice.speciesCode),
    ['coohaw', 'pygnut', 'rebnut', 'rethaw', 'whbnut']
  );
});

test('suggestions are the species whose name holds the typed text anywhere, ignoring case and punctuation', () => {
  const choices = speciesChoices(speciesGroups);
  const names = (text: string) => matchingSpecies(choices, text).map((choice) => choice.comName);

  assert.deepEqual(names('hawk'), ["Cooper's Hawk", 'Red-tailed Hawk']);
  assert.deepEqual(names('coopers'), ["Cooper's Hawk"]);
  assert.deepEqual(names('NUTH'), ['Pygmy Nuthatch', 'Red-breasted Nuthatch', 'White-breasted Nuthatch']);
  assert.deepEqual(names('red breasted'), ['Red-breasted Nuthatch']);
  assert.deepEqual(names('owl'), []);
  assert.deepEqual(names(" -' "), []);
});

test('a picked species keeps only its rows, in both lists', () => {
  const codes = (groups: SightingGroups<ReturnType<typeof speciesReport>>) => ({
    notable: groups.notable.map((row) => row.item.speciesCode),
    regular: groups.regular.map((row) => row.item.speciesCode),
  });

  assert.deepEqual(codes(onlySpecies(speciesGroups, 'coohaw')), { notable: [], regular: ['coohaw'] });
  assert.deepEqual(codes(onlySpecies(speciesGroups, 'pygnut')), { notable: ['pygnut'], regular: [] });
  assert.equal(onlySpecies(speciesGroups, null), speciesGroups);
});

test('recent sightings hide only when the picked species is notable', () => {
  const row = sortNearby([{ speciesCode: 'snoowl', lng: -93.25, lat: 44.95 }], here, null);
  const onlyNotable = { notable: row, regular: [] };

  assert.equal(isRecentSightingsHidden(onlyNotable, true), true);
  assert.equal(isRecentSightingsHidden(onlyNotable, false), false);
  assert.equal(isRecentSightingsHidden({ notable: [], regular: [] }, true), false);
  assert.equal(isRecentSightingsHidden({ notable: row, regular: row }, true), false);
});

test('with no recent rows, the line says whether anything else was reported', () => {
  const row = sortNearby([{ speciesCode: 'snoowl', lng: -93.25, lat: 44.95 }], here, null);

  assert.equal(noRecentSightingsText({ notable: row, regular: [] }), 'No other sightings reported here in that time.');
  assert.equal(noRecentSightingsText({ notable: [], regular: [] }), 'No sightings reported here in that time.');
});

test('with a pinned query, that query is used wherever the person is', () => {
  const pinned: NearbyQuery = { center: [-93.25, 44.95], radiusMiles: 15 };

  assert.equal(nearbyQuery(pinned, null, null, NEARBY_RADIUS_MILES), pinned);
  assert.equal(nearbyQuery(pinned, [-80, 30], null, NEARBY_RADIUS_MILES), pinned);
});

test('with nothing pinned and no position yet, there is no query', () => {
  assert.equal(nearbyQuery(null, null, null, NEARBY_RADIUS_MILES), null);
});

test('with nothing pinned, the query stays put until the person is half its radius away', () => {
  const first = nearbyQuery(null, [-93.25, 44.95], null, NEARBY_RADIUS_MILES);
  assert.deepEqual(first, { center: [-93.25, 44.95], radiusMiles: NEARBY_RADIUS_MILES });

  const halfRadiusInDegrees = NEARBY_RADIUS_MILES / 2 / MILES_PER_DEGREE_LATITUDE;
  const stillClose: [number, number] = [-93.25, 44.95 + halfRadiusInDegrees * 0.98];
  assert.equal(nearbyQuery(null, stillClose, first, NEARBY_RADIUS_MILES), first);

  const movedAway: [number, number] = [-93.25, 44.95 + halfRadiusInDegrees * 1.02];
  assert.deepEqual(nearbyQuery(null, movedAway, first, NEARBY_RADIUS_MILES), { center: movedAway, radiusMiles: NEARBY_RADIUS_MILES });
});

test('an earlier query too small to cover half the radius around the person is replaced', () => {
  const small: NearbyQuery = { center: [-93.25, 44.95], radiusMiles: NEARBY_RADIUS_MILES / 2 };

  assert.notEqual(nearbyQuery(null, [-93.25, 44.951], small, NEARBY_RADIUS_MILES), small);
});

test('a new radius starts a new search around the person, even close to the last one', () => {
  const wide = nearbyQuery(null, [-93.25, 44.95], null, 25);
  const closeBy: [number, number] = [-93.25, 44.951];

  assert.deepEqual(nearbyQuery(null, closeBy, wide, 2), { center: closeBy, radiusMiles: 2 });
});

test('names the compass point a place lies toward', () => {
  const center: [number, number] = [-93.25, 44.95];
  assert.equal(compassPoint(bearingDegrees(center, [-93.25, 45.05])), 'N');
  assert.equal(compassPoint(bearingDegrees(center, [-93.15, 44.95])), 'E');
  assert.equal(compassPoint(bearingDegrees(center, [-93.25, 44.85])), 'S');
  assert.equal(compassPoint(bearingDegrees(center, [-93.35, 44.95])), 'W');
  assert.equal(compassPoint(bearingDegrees(center, [-93.15, 45.02])), 'NE');
  assert.equal(compassPoint(bearingDegrees(center, [-93.35, 44.88])), 'SW');
});

test('wraps around north, so bearings just either side of it are both N', () => {
  assert.equal(compassPoint(350), 'N');
  assert.equal(compassPoint(10), 'N');
  assert.equal(compassPoint(22.4), 'N');
  assert.equal(compassPoint(22.6), 'NE');
  assert.equal(compassPoint(337.6), 'N');
  assert.equal(compassPoint(337.4), 'NW');
});

test('points east across the antimeridian rather than the long way round', () => {
  assert.equal(compassPoint(bearingDegrees([179.95, 52], [-179.95, 52])), 'E');
  assert.equal(compassPoint(bearingDegrees([-179.95, 52], [179.95, 52])), 'W');
});

test('points along the compass far north, where meridians crowd together', () => {
  assert.equal(compassPoint(bearingDegrees([-156.79, 71.29], [-156.5, 71.29])), 'E');
  assert.equal(compassPoint(bearingDegrees([-156.79, 71.29], [-156.79, 71.4])), 'N');
});

test('gives no direction when the place is too close to tell which way', () => {
  assert.equal(directionTo([-93.25, 44.95], [-93.25, 44.9513], 0.09), null);
  assert.equal(directionTo([-93.25, 44.95], [-93.25, 44.9515], 0.1), 'N');
});

test('gives each sorted row the direction from the person', () => {
  const rows = sortNearby([nearOutside, farInside], here, null);
  assert.deepEqual(
    rows.map((row) => row.direction),
    ['N', 'S']
  );
});

test('a species keeps its newest report inside, even when a newer one elsewhere hid it from the main search', () => {
  const isInside: RegionTest = (place) => place.lng > -93.3;
  const report = (speciesCode: string, lng: number, obsDt: string) => ({ speciesCode, lng, lat: 44.95, obsDt });
  const wide = [
    report('whtspa', -93.4, '2026-11-27 09:00'),
    report('sancra', -93.25, '2026-11-26 08:00'),
    report('amecro', -93.4, '2026-11-27 10:00'),
  ];
  const close = [
    report('whtspa', -93.25, '2026-11-25 08:00'),
    report('whtspa', -93.2, '2026-11-25 14:00'),
    report('sancra', -93.25, '2026-11-24 08:00'),
    report('dowwoo', -93.25, '2026-11-25 08:00'),
    report('norcar', -93.35, '2026-11-25 08:00'),
  ];

  assert.deepEqual(withNewestInside(wide, close, isInside), [
    report('whtspa', -93.2, '2026-11-25 14:00'),
    report('sancra', -93.25, '2026-11-26 08:00'),
    report('amecro', -93.4, '2026-11-27 10:00'),
    report('dowwoo', -93.25, '2026-11-25 08:00'),
  ]);
});

test('only hotspots inside with a report in the days back, or with no report date, are asked about', () => {
  const isInside: RegionTest = (place) => place.lng > -93.3;
  const hotspot = (locId: string, lng: number, latestObsDt?: string) => ({ locId, lng, lat: 44.95, latestObsDt });
  const places = [
    hotspot('recent', -93.25, '2026-11-22 07:00'),
    hotspot('stale', -93.25, '2026-11-21 18:00'),
    hotspot('undated', -93.25),
    hotspot('outside', -93.4, '2026-11-28 07:00'),
  ];

  assert.deepEqual(recentlyVisitedInside(places, isInside, 7, new Date(2026, 10, 29, 12)), ['recent', 'undated']);
});

test('with no order picked, sightings sort by distance with an origin and by date without one', () => {
  assert.equal(sightingOrder(null, true), 'distance');
  assert.equal(sightingOrder(null, false), 'date');
});

test('distance falls back to date when there is no origin, and other picks stay', () => {
  assert.equal(sightingOrder('distance', false), 'date');
  assert.equal(sightingOrder('distance', true), 'distance');
  assert.equal(sightingOrder('place', false), 'place');
});

function sighting(comName: string, locName: string, obsDt: string, lat: number) {
  return { speciesCode: comName.toLowerCase(), comName, locName, obsDt, lng: -93.25, lat };
}

// Each field orders these differently.
const crow = sighting('American Crow', 'A Lake', '2026-12-08 09:00', 45.05);
const owl = sighting('Snowy Owl', 'C Park', '2026-12-09 07:00', 45.1);
const wren = sighting('Winter Wren', 'B Marsh', '2026-12-07 15:30', 45.03);
const unsorted = sortNearby([owl, wren, crow], here, null);

function speciesInOrder(order: SightingOrder): string[] {
  return sortSightings({ notable: [], regular: unsorted }, order).regular.map(({ item }) => item.comName);
}

test('sorts sightings by name, place, newest date, or nearest', () => {
  assert.deepEqual(speciesInOrder('name'), ['American Crow', 'Snowy Owl', 'Winter Wren']);
  assert.deepEqual(speciesInOrder('place'), ['American Crow', 'Winter Wren', 'Snowy Owl']);
  assert.deepEqual(speciesInOrder('date'), ['Snowy Owl', 'American Crow', 'Winter Wren']);
  assert.deepEqual(speciesInOrder('distance'), ['Winter Wren', 'American Crow', 'Snowy Owl']);
});

test('the sort keeps rows in the region ahead of the rest, in both lists', () => {
  const inside = sighting('Bald Eagle', 'Z River', '2026-12-01', 44.95);
  const rows = sortNearby([crow, inside], here, isInRegion);
  const sorted = sortSightings({ notable: rows, regular: rows }, 'name');
  assert.deepEqual(sorted.notable.map(({ item }) => item.comName), ['Bald Eagle', 'American Crow']);
  assert.deepEqual(sorted.regular.map(({ item }) => item.comName), ['Bald Eagle', 'American Crow']);
});

test('sightings at the same place break the tie by name, then nearest', () => {
  const nearJay = sighting('Blue Jay', 'Same Park', '2026-12-08', 45.03);
  const farJay = { ...sighting('Blue Jay', 'Same Park', '2026-12-08', 45.1), speciesCode: 'blujay2' };
  const cardinal = sighting('Northern Cardinal', 'Same Park', '2026-12-08', 45.02);
  const farthestFirst = sortNearby([cardinal, farJay, nearJay], here, null).reverse();
  const sorted = sortSightings({ notable: farthestFirst, regular: [] }, 'place').notable;
  assert.deepEqual(
    sorted.map(({ item }) => [item.comName, item.lat]),
    [
      ['Blue Jay', 45.03],
      ['Blue Jay', 45.1],
      ['Northern Cardinal', 45.02],
    ]
  );
});

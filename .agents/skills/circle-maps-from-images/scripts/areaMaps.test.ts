import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { CBC_CIRCLE_RADIUS_MILES } from '../../../../apps/cbc-manager/src/services/cbcCircle.ts';
import { parseGeoJsonText } from '../../../../apps/cbc-manager/src/services/kmlParser.ts';
import {
  AreaMapsInputError,
  buildOutline,
  checkTiling,
  CornerAmbiguousError,
  CornerNotFoundError,
  fetchOverpass,
  OverpassQueryError,
  OverpassUnavailableError,
  importFile,
  joinRoad,
  keepHeading,
  parseCenter,
  readAreaFile,
  readRoadLines,
  RoadBranchesError,
  SideBrokenError,
  areaFeature,
  type AreaOutline,
  type Position,
  type Side,
} from './areaMaps.ts';

const CENTER = { lat: 44.8, lng: -93.3 };
const METERS_PER_DEGREE = (6_371_000 * Math.PI) / 180;
const RADIUS_METERS = CBC_CIRCLE_RADIUS_MILES * 1609.344;

/** A position `east` and `north` meters from the circle center. */
function at(east: number, north: number): Position {
  return [
    CENTER.lng + east / (METERS_PER_DEGREE * Math.cos((CENTER.lat * Math.PI) / 180)),
    CENTER.lat + north / METERS_PER_DEGREE,
  ];
}

function metersFromCenter([lng, lat]: Position): number {
  const east = (lng - CENTER.lng) * METERS_PER_DEGREE * Math.cos((CENTER.lat * Math.PI) / 180);
  const north = (lat - CENTER.lat) * METERS_PER_DEGREE;
  return Math.hypot(east, north);
}

function closeTo(actual: Position, expected: Position): void {
  assert.ok(Math.abs(actual[0] - expected[0]) < 1e-5 && Math.abs(actual[1] - expected[1]) < 1e-5, `${actual} vs ${expected}`);
}

const eastWest = (label: string, north: number): Side => ({
  label,
  kind: 'line',
  pieces: [[at(-40_000, north), at(40_000, north)]],
});
const northSouth = (label: string, east: number): Side => ({
  label,
  kind: 'line',
  pieces: [[at(east, -40_000), at(east, 40_000)]],
});

test('buildOutline cuts each road between the roads before and after it', () => {
  const area = buildOutline(
    '17 - Test',
    [eastWest('North St', 1000), northSouth('East Ave', 1000), eastWest('South St', 0), northSouth('West Ave', 0)],
    CENTER
  );
  assert.equal(area.ring.length, 5);
  [at(0, 1000), at(1000, 1000), at(1000, 0), at(0, 0), at(0, 1000)].forEach((corner, i) => closeTo(area.ring[i], corner));
});

test('buildOutline follows the short way around the circle for an edge area', () => {
  const area = buildOutline(
    '3 - Edge',
    [
      { ...eastWest('North St', 1000), near: at(12_000, 1000) },
      { label: 'circle', kind: 'circle', near: at(0, -12_000) },
      northSouth('West Ave', 0),
    ],
    CENTER
  );
  const arc = area.ring.filter((p) => Math.abs(metersFromCenter(p) - RADIUS_METERS) < 5);
  assert.ok(arc.length > 50 && arc.length < 200, `arc has ${arc.length} points`);
  assert.ok(area.ring.every((p) => metersFromCenter(p) <= RADIUS_METERS + 1));
  const southeast = at(RADIUS_METERS * Math.SQRT1_2, -RADIUS_METERS * Math.SQRT1_2);
  const metersTo = (a: Position, b: Position) => Math.hypot(a[0] - b[0], a[1] - b[1]) * METERS_PER_DEGREE;
  assert.ok(area.ring.some((p) => metersTo(p, southeast) < 200), 'the arc runs through the southeast, the short way');
});

test('buildOutline joins a road that stops just short of the next one', () => {
  const shortRoad: Side = { label: 'East Ave', kind: 'line', pieces: [[at(1000, 1020), at(1000, -20_000)]] };
  const area = buildOutline(
    '1',
    [eastWest('North St', 1000), shortRoad, eastWest('South St', 0), northSouth('West Ave', 0)],
    CENTER
  );
  closeTo(area.ring[1], at(1000, 1000));
});

test('buildOutline refuses sides that never come near each other', () => {
  const farRoad: Side = { label: 'East Ave', kind: 'line', pieces: [[at(1000, 900), at(1000, -20_000)]] };
  assert.throws(
    () => buildOutline('1', [eastWest('North St', 1000), farRoad, eastWest('South St', 0), northSouth('West Ave', 0)], CENTER),
    (error: unknown) => {
      if (!(error instanceof CornerNotFoundError) || Math.round(error.closestMeters) !== 100) return false;
      assert.deepEqual([error.endingSide, error.otherSide], ['East Ave', 'North St']);
      closeTo(error.end, at(1000, 900));
      closeTo(error.nearest, at(1000, 1000));
      return true;
    }
  );
});

test('buildOutline asks for a near point when two sides cross twice, and uses it', () => {
  const bend: Side = { label: 'River', kind: 'line', pieces: [[at(-500, -20_000), at(-500, 2000), at(500, 2000), at(500, -20_000)]] };
  const sides = (near?: Position): Side[] => [
    { ...eastWest('North St', 1000), near },
    { ...bend, near: at(500, 0) },
    eastWest('South St', 0),
    northSouth('West Ave', -3000),
  ];
  assert.throws(() => buildOutline('2', sides(), CENTER), CornerAmbiguousError);
  const area = buildOutline('2', sides(at(500, 1000)), CENTER);
  closeTo(area.ring[1], at(500, 1000));
});

test('buildOutline takes roads that meet at a shared node, as OpenStreetMap roads do, as one corner', () => {
  const north: Side = { label: 'North St', kind: 'line', pieces: [[at(-3000, 1000), at(1000, 1000), at(3000, 1000)]] };
  const east: Side = { label: 'East Ave', kind: 'line', pieces: [[at(1000, 3000), at(1000, 1000), at(1000, -3000)]] };
  const southEndingAtEast: Side = { label: 'South St', kind: 'line', pieces: [[at(-3000, 0), at(1000, 0)]] };
  const west: Side = { label: 'West Ave', kind: 'line', pieces: [[at(0, 3000), at(0, 1000), at(0, 0), at(0, -3000)]] };
  const area = buildOutline('1', [north, east, southEndingAtEast, west], CENTER);
  [at(0, 1000), at(1000, 1000), at(1000, 0), at(0, 0), at(0, 1000)].forEach((corner, i) => closeTo(area.ring[i], corner));
});

test('buildOutline takes the long way around the circle when a side asks for it', () => {
  const river: Side = { label: 'River', kind: 'line', pieces: [[at(-40_000, -2000), at(40_000, -2000)]] };
  const south = buildOutline('1 - South', [{ ...river, near: at(12_000, -2000) }, { label: 'circle', kind: 'circle', near: at(-12_000, -2000) }], CENTER);
  const north = buildOutline(
    '2 - North',
    [{ ...river, near: at(12_000, -2000) }, { label: 'circle', kind: 'circle', near: at(-12_000, -2000), isLongArc: true }],
    CENTER
  );
  assert.ok(north.ring.some((p) => metersFromCenter(p) > RADIUS_METERS - 5 && p[1] > at(0, RADIUS_METERS - 10)[1]));
  const report = checkTiling([south, north], CENTER, 200);
  assert.equal(report.overlapCount, 0);
  assert.equal(report.gapCount, 0);
});

test('buildOutline uses the stretch of a broken road that meets both neighbors', () => {
  const brokenNorth: Side = {
    label: 'North St',
    kind: 'line',
    pieces: [[at(-3000, 1000), at(-2000, 1000)], [at(-500, 1000), at(3000, 1000)]],
  };
  const area = buildOutline('1', [brokenNorth, northSouth('East Ave', 1000), eastWest('South St', 0), northSouth('West Ave', 0)], CENTER);
  closeTo(area.ring[0], at(0, 1000));
});

test('buildOutline names the ends to bridge when a side breaks between its corners', () => {
  const brokenNorth: Side = {
    label: 'North St',
    kind: 'line',
    pieces: [[at(-3000, 1000), at(400, 1000)], [at(600, 1000), at(3000, 1000)]],
  };
  assert.throws(
    () => buildOutline('1', [brokenNorth, northSouth('East Ave', 1000), eastWest('South St', 0), northSouth('West Ave', 0)], CENTER),
    (error: unknown) => {
      if (!(error instanceof SideBrokenError)) return false;
      closeTo(error.breakFrom, at(400, 1000));
      closeTo(error.breakTo, at(600, 1000));
      return true;
    }
  );
});

test('a drawn piece between the ends SideBrokenError names joins the OpenStreetMap stretches', () => {
  const west: Position = [-93.3100007, 44.8090093];
  const east: Position = [-93.2900003, 44.8090091];
  const stretches = [[[-93.33, 44.8090094], west], [east, [-93.27, 44.809009]]] as const;
  const north: Side = { label: 'North St', kind: 'line', pieces: stretches };
  const sides = (top: Side): Side[] => [top, northSouth('East Ave', 1000), eastWest('South St', 0), northSouth('West Ave', -2000)];
  let named: SideBrokenError | undefined;
  try {
    buildOutline('1', sides(north), CENTER);
  } catch (error) {
    if (error instanceof SideBrokenError) named = error;
  }
  assert.ok(named, 'expected SideBrokenError');
  const bridged = joinRoad('North St', [...stretches, [named.breakFrom, named.breakTo]]);
  assert.equal(bridged.length, 1);
  assert.equal(buildOutline('1', sides({ ...north, pieces: bridged }), CENTER).ring.length, 5 + 2);
});

test('buildOutline refuses sides that meet at one point and close no area', () => {
  assert.throws(() => buildOutline('1', [eastWest('North St', 1000), northSouth('East Ave', 1000)], CENTER), AreaMapsInputError);
});

test('buildOutline refuses a name without a leading area code', () => {
  assert.throws(
    () => buildOutline('Bloomington', [eastWest('North St', 1000), northSouth('East Ave', 1000)], CENTER),
    AreaMapsInputError
  );
});

test('joinRoad chains ways in any order and direction', () => {
  const a = at(0, 0);
  const b = at(100, 0);
  const c = at(200, 0);
  const d = at(300, 0);
  const [joined, ...others] = joinRoad('Main St', [[b, c], [b, a], [c, d]]);
  assert.deepEqual(others, []);
  assert.deepEqual(joined[0][0] === a[0] ? joined : [...joined].reverse(), [a, b, c, d]);
});

test('joinRoad gives one line per stretch of a road with a break', () => {
  const stretches = joinRoad('Main St', [[at(0, 0), at(100, 0)], [at(300, 0), at(400, 0)], [at(100, 0), at(200, 0)]]);
  assert.deepEqual(stretches, [[at(0, 0), at(100, 0), at(200, 0)], [at(300, 0), at(400, 0)]]);
});

test('joinRoad refuses a branch', () => {
  const a = at(0, 0);
  const b = at(100, 0);
  assert.throws(
    () => joinRoad('Main St', [[a, b], [b, at(200, 0)], [b, at(100, 100)]]),
    (error: unknown) => error instanceof RoadBranchesError && error.label === 'Main St'
  );
});

test('readRoadLines reads Overpass ways, skips nodes, and points one-way ways the way traffic goes', () => {
  const north = [{ lat: 44.8, lon: -93.3 }, { lat: 44.81, lon: -93.3 }];
  const overpass = {
    elements: [
      { type: 'node', lat: 1, lon: 2 },
      { type: 'way', geometry: north },
      { type: 'way', tags: { oneway: 'yes' }, geometry: north },
      { type: 'way', tags: { oneway: '-1' }, geometry: north },
    ],
  };
  assert.deepEqual(readRoadLines(overpass, 'road.json'), [
    { line: [[-93.3, 44.8], [-93.3, 44.81]], isOneWay: false },
    { line: [[-93.3, 44.8], [-93.3, 44.81]], isOneWay: true },
    { line: [[-93.3, 44.81], [-93.3, 44.8]], isOneWay: true },
  ]);
});

test('keepHeading keeps one carriageway of a divided road and every two-way piece', () => {
  const eastbound = { line: [at(0, 10), at(500, 10)], isOneWay: true };
  const westbound = { line: [at(500, -10), at(0, -10)], isOneWay: true };
  const twoWay = { line: [at(500, 0), at(400, 0)], isOneWay: false };
  assert.deepEqual(keepHeading([eastbound, westbound, twoWay], 'east'), [eastbound, twoWay]);
  assert.deepEqual(keepHeading([eastbound, westbound, twoWay], 'west'), [westbound, twoWay]);
});

test('readRoadLines refuses an Overpass answer without geometry', () => {
  assert.throws(() => readRoadLines({ elements: [{ type: 'way', nodes: [1, 2] }] }, 'road.json'), AreaMapsInputError);
});

test('parseCenter reads lat,lng and refuses anything else', () => {
  assert.deepEqual(parseCenter('44.8, -93.3'), { lat: 44.8, lng: -93.3 });
  assert.throws(() => parseCenter('-93.3'), AreaMapsInputError);
  assert.throws(() => parseCenter('144.8,-93.3'), AreaMapsInputError);
});

function square(name: string, west: number, south: number, size: number): AreaOutline {
  return buildOutline(
    name,
    [eastWest('N', south + size), northSouth('E', west + size), eastWest('S', south), northSouth('W', west)],
    CENTER
  );
}

test('checkTiling finds a gap, an overlap, and an area past the circle', () => {
  const halves = [
    buildOutline('1 - West', [eastWest('N', 30_000), northSouth('Mid', 0), eastWest('S', -30_000), northSouth('W', -30_000)], CENTER),
    buildOutline('2 - East', [eastWest('N', 30_000), northSouth('E', 30_000), eastWest('S', -30_000), northSouth('Mid', 1000)], CENTER),
    square('3 - Overlap', 2000, 2000, 1000),
  ];
  const report = checkTiling(halves, CENTER, 200);
  assert.equal(report.gapCount, 1);
  assert.equal(report.gaps.length, 1);
  assert.ok(Math.abs(report.gaps[0].squareMeters - 1000 * 2 * RADIUS_METERS) < 0.1 * 1000 * 2 * RADIUS_METERS);
  assert.deepEqual(
    report.overlaps.map((cluster) => cluster.codes),
    [['2 - East', '3 - Overlap']]
  );
  assert.deepEqual(report.outsideCircle.map((area) => area.name), ['1 - West', '2 - East']);
});

test('checkTiling reports nothing when neighbors share their edge lines', () => {
  const west = buildOutline('1', [eastWest('N', 1000), northSouth('Mid', 500), eastWest('S', 0), northSouth('W', 0)], CENTER);
  const east = buildOutline('2', [eastWest('N', 1000), northSouth('E', 1000), eastWest('S', 0), northSouth('Mid', 500)], CENTER);
  const report = checkTiling([west, east], CENTER, 50);
  assert.deepEqual(report.overlaps, []);
  assert.ok(report.gaps.every((gap) => gap.samplePoint[1] > at(0, 1000)[1] || gap.samplePoint[1] < CENTER.lat || gap.samplePoint[0] < CENTER.lng || gap.samplePoint[0] > at(1000, 0)[0]));
});

test('the import file loads in the circle manager with each area code and the circle outline', () => {
  const areas = [square('17 - North', 0, 0, 1000), square('Area 4N', 0, -1000, 1000), square('Zone 3E', -1000, 0, 1000)];
  const parsed = parseGeoJsonText(JSON.stringify(importFile(areas, CENTER)));
  assert.deepEqual(
    parsed.map((boundary) => [boundary.code, Boolean(boundary.isOuterCircle)]),
    [['17', false], ['4N', false], ['3E', false], ['Circle boundary', true]]
  );
});

test('readAreaFile reads back what the outline command writes', () => {
  const area = square('5 - Round trip', 0, 0, 1000);
  assert.deepEqual(readAreaFile(JSON.parse(JSON.stringify(areaFeature(area))), 'area.geojson'), area);
  assert.throws(() => readAreaFile({ type: 'Feature', properties: {}, geometry: {} }, 'area.geojson'), AreaMapsInputError);
});

/** A local Overpass stand-in that gives each answer in turn, and records each query it got. */
async function withOverpass(answers: readonly { status: number; body: string }[], run: (url: string, queries: string[]) => Promise<void>) {
  const queries: string[] = [];
  const server = createServer((request, response) => {
    assert.match(request.headers['user-agent'] ?? '', /^circle-maps-from-images/);
    let body = '';
    request.on('data', (chunk) => (body += chunk));
    request.on('end', () => {
      queries.push(new URLSearchParams(body).get('data') ?? '');
      const answer = answers[Math.min(queries.length, answers.length) - 1];
      response.writeHead(answer.status, { 'content-type': 'application/json' }).end(answer.body);
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  try {
    await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/interpreter`, queries);
  } finally {
    await new Promise((done) => server.close(done));
  }
}

const WAY_ANSWER = JSON.stringify({ elements: [{ type: 'way', geometry: [{ lat: 44.8, lon: -93.3 }, { lat: 44.81, lon: -93.3 }] }] });

test('fetchOverpass retries a busy server and a partial answer, then returns the answer', async () => {
  await withOverpass(
    [
      { status: 504, body: '<html>busy</html>' },
      { status: 200, body: JSON.stringify({ elements: [], remark: 'runtime error: Query timed out' }) },
      { status: 200, body: WAY_ANSWER },
    ],
    async (url, queries) => {
      assert.deepEqual(await fetchOverpass('way["name"="Main St"];out geom;', url, [0, 0, 0]), JSON.parse(WAY_ANSWER));
      assert.deepEqual(queries, Array(3).fill('way["name"="Main St"];out geom;'));
    }
  );
});

test('fetchOverpass gives up after its last wait', async () => {
  await withOverpass([{ status: 429, body: '' }], async (url, queries) => {
    await assert.rejects(
      fetchOverpass('way;out geom;', url, [0, 0]),
      (error: unknown) => error instanceof OverpassUnavailableError && error.lastProblem === 'HTTP 429'
    );
    assert.equal(queries.length, 3);
  });
});

test('fetchOverpass stops at once when the server rejects the query', async () => {
  await withOverpass([{ status: 400, body: 'Error: line 1: parse error: unexpected token' }], async (url, queries) => {
    await assert.rejects(
      fetchOverpass('way[;out geom;', url, [0, 0]),
      (error: unknown) => error instanceof OverpassQueryError && error.status === 400 && error.detail.includes('parse error')
    );
    assert.equal(queries.length, 1);
  });
});

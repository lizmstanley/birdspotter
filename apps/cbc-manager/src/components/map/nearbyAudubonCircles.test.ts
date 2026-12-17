import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ListedCircle } from '@birdspotter/birding-core/audubonCircleList.ts';
import { distanceMiles } from '@birdspotter/birding-core/nearby.ts';
import {
  buildNearbyCircleFeatures,
  nearbyCircleLabelText,
  selectNearbyAudubonCircles,
} from './nearbyAudubonCircles.ts';

function circle(code: string, name: string, lat: number, lng: number): ListedCircle {
  return { code, name, state: 'MN', lat, lng, countDate: null };
}

// Reference point: Bloomington (MNBL) at 44.8151, -93.2212.
// +0.2 deg lat is ~13.82 miles (overlapping); +0.25 deg lat is ~17.27 miles (nearby, not overlapping);
// +0.8 deg lat is ~55.28 miles (beyond 40-mile scout radius).
const MNBL = circle('MNBL', 'Bloomington', 44.8151, -93.2212);
const OVERLAP = circle('MNMI', 'Minneapolis', 45.0151, -93.2212);
const NEARBY = circle('MNHA', 'Hastings', 45.0651, -93.2212);
const FAR = circle('MNDU', 'Duluth', 46.79, -92.1);

test('selects nothing when zoomed out and no scouting center is placed', () => {
  const result = selectNearbyAudubonCircles([MNBL, OVERLAP, FAR], {
    scoutCenter: null,
    audubonOrigin: null,
    viewport: { center: [MNBL.lng, MNBL.lat], radiusMiles: 400, zoom: 6 },
  });
  assert.deepEqual(result, []);
});

test('shows intersecting circles in a zoomed-in viewport before a scouting target is placed', () => {
  // Center is 28 miles from MNBL (outside the 25-mile viewport radius, but its 7.5-mile circle reaches 20.5 miles).
  const edge = circle('MNED', 'Edge', 44.8151 + 28 / 69.05, -93.2212);
  // Center is 35 miles from MNBL (its 7.5-mile circle stops at 27.5 miles, outside the 25-mile viewport).
  const outside = circle('MNOUT', 'Outside', 44.8151 + 35 / 69.05, -93.2212);
  const result = selectNearbyAudubonCircles([MNBL, OVERLAP, edge, outside, FAR], {
    scoutCenter: null,
    audubonOrigin: null,
    viewport: { center: [MNBL.lng, MNBL.lat], radiusMiles: 25, zoom: 9 },
  });
  assert.deepEqual(
    result.map((r) => [r.circle.code, r.isOverlapping, r.distanceMiles]),
    [
      ['MNBL', false, null],
      ['MNMI', false, null],
      ['MNED', false, null],
    ]
  );
});

test('flags circles strictly under 15 miles as overlapping and leaves 15+ miles unflagged', () => {
  // Exact 15.0 miles vs 14.9 miles along the meridian.
  const almost15 = circle('C149', 'Almost', 44.8151 + 14.9 / 69.05, -93.2212);
  const justOver15 = circle('C151', 'Separate', 44.8151 + 15.1 / 69.05, -93.2212);
  assert.ok(distanceMiles([MNBL.lng, MNBL.lat], [almost15.lng, almost15.lat]) < 15);
  assert.ok(distanceMiles([MNBL.lng, MNBL.lat], [justOver15.lng, justOver15.lat]) >= 15);

  const result = selectNearbyAudubonCircles([almost15, justOver15, FAR], {
    scoutCenter: [MNBL.lng, MNBL.lat],
    audubonOrigin: null,
    viewport: null,
  });
  assert.deepEqual(
    result.map((r) => [r.circle.code, r.isOverlapping]),
    [
      ['C149', true],
      ['C151', false],
    ]
  );
});

test('excludes a previewed Audubon circle only while the pin stays at its origin', () => {
  const origin = { code: 'MNBL', lat: 44.818, lng: -93.2212 }; // Slightly offset like live page details.
  const atOrigin = selectNearbyAudubonCircles([MNBL, OVERLAP, NEARBY], {
    scoutCenter: [origin.lng, origin.lat],
    audubonOrigin: origin,
    viewport: null,
  });
  assert.deepEqual(
    atOrigin.map((r) => r.circle.code),
    ['MNMI', 'MNHA']
  );

  // Dragging 2 miles south brings the original Audubon circle back as overlapping and clears MNMI (15.7 mi away).
  const dragged = selectNearbyAudubonCircles([MNBL, OVERLAP, NEARBY], {
    scoutCenter: [origin.lng, origin.lat - 0.03],
    audubonOrigin: origin,
    viewport: null,
  });
  assert.deepEqual(
    dragged.map((r) => [r.circle.code, r.isOverlapping]),
    [
      ['MNBL', true],
      ['MNMI', false],
      ['MNHA', false],
    ]
  );
});

test('keeps overlapping circles ahead of distant ones when maxCircles caps dense areas', () => {
  const denseNearby = Array.from({ length: 10 }, (_, i) =>
    circle(`N${String(i).padStart(2, '0')}`, `Nearby ${i}`, 44.8151 + (16 + i) / 69.05, -93.2212)
  );
  // Center the viewport near N04/N05 (20.2 mi north) so non-overlapping circles sit closer to viewport than MNMI.
  const result = selectNearbyAudubonCircles([...denseNearby, OVERLAP], {
    scoutCenter: [MNBL.lng, MNBL.lat],
    audubonOrigin: null,
    viewport: { center: [MNBL.lng, 44.8151 + 20.2 / 69.05], radiusMiles: 10, zoom: 9 },
    maxCircles: 3,
  });
  assert.deepEqual(
    result.map((r) => r.circle.code),
    ['MNMI', 'N04', 'N05']
  );
});

test('builds 7.5-mile GeoJSON polygons carrying circle identity and overlap state', () => {
  const selected = selectNearbyAudubonCircles([OVERLAP, NEARBY], {
    scoutCenter: [MNBL.lng, MNBL.lat],
    audubonOrigin: null,
    viewport: null,
  });
  const collection = buildNearbyCircleFeatures(selected);
  assert.equal(collection.features.length, 2);
  assert.deepEqual(collection.features[0]?.properties, {
    code: 'MNMI',
    name: 'Minneapolis',
    state: 'MN',
    isOverlapping: true,
  });
  assert.equal(collection.features[0]?.geometry.type, 'Polygon');
  const ring = collection.features[0]?.geometry.coordinates[0] ?? [];
  assert.ok(ring.length > 10);
  for (const [lng, lat] of ring) {
    const miles = distanceMiles([OVERLAP.lng, OVERLAP.lat], [lng, lat]);
    assert.ok(miles > 7.4 && miles < 7.6, `expected ~7.5-mile radius vertex, got ${miles}`);
  }
  assert.equal(collection.features[1]?.properties?.isOverlapping, false);
});

test('formats circle labels without repeating the code when name equals code', () => {
  assert.equal(nearbyCircleLabelText({ code: 'MNBL', name: 'Bloomington' }), 'Bloomington (MNBL)');
  assert.equal(nearbyCircleLabelText({ code: 'MNBL', name: 'MNBL' }), 'MNBL');
});

test('uses live audubonOrigin coordinates when dragging away from a circle whose cached list coords differ', () => {
  const cachedMnbl = circle('MNBL', 'Bloomington', 44.8151, -93.2212);
  const liveOrigin = { code: 'MNBL', lat: 44.8151 + 2 / 69.05, lng: -93.2212 };
  // 16 miles north of cached coords (not overlapping), but 14 miles north of liveOrigin (overlapping).
  const scoutCenter: [number, number] = [-93.2212, 44.8151 + 16 / 69.05];

  const result = selectNearbyAudubonCircles([cachedMnbl], {
    scoutCenter,
    audubonOrigin: liveOrigin,
    viewport: null,
  });

  assert.equal(result.length, 1);
  assert.equal(result[0]?.circle.lat, liveOrigin.lat);
  assert.equal(result[0]?.circle.lng, liveOrigin.lng);
  assert.equal(result[0]?.isOverlapping, true);
});

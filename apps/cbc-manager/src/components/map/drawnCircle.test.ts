import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KM_PER_MILE } from '@birdspotter/birding-core/distanceUnit.ts';
import { MAX_DRAWN_RADIUS_MILES, MIN_DRAWN_RADIUS_MILES, drawnRadiusMiles, roundedCenter } from './drawnCircle.ts';

const center = { lat: 46.79, lng: -92.1 };

test('radius is the distance from center to edge, to 2 decimals', () => {
  // One degree of latitude is about 69.09 miles.
  const edge = { lat: center.lat + 0.1, lng: center.lng };
  assert.equal(drawnRadiusMiles(center, edge), 6.91);
});

test('a press without a drag gives the smallest radius eBird searches', () => {
  assert.equal(drawnRadiusMiles(center, center), MIN_DRAWN_RADIUS_MILES);
});

test('a drag past 50 km gives the largest radius eBird searches', () => {
  assert.equal(drawnRadiusMiles(center, { lat: center.lat + 2, lng: center.lng }), MAX_DRAWN_RADIUS_MILES);
});

test('the radius range stays inside the 1 to 50 km eBird searches', () => {
  assert.equal(MIN_DRAWN_RADIUS_MILES, 0.63);
  assert.equal(MAX_DRAWN_RADIUS_MILES, 31.06);
  assert.ok(MIN_DRAWN_RADIUS_MILES * KM_PER_MILE >= 1);
  assert.ok(MAX_DRAWN_RADIUS_MILES * KM_PER_MILE <= 50);
});

test('center rounds to 5 decimals', () => {
  assert.deepEqual(roundedCenter({ lat: 46.7912345, lng: -92.1098765 }), { lat: 46.79123, lng: -92.10988 });
});

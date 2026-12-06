import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { LiveLocation } from '@birdspotter/birding-core/locationTracking.ts';
import { countCircle } from './areaRegion.ts';
import { locationLine } from './locationLine.ts';
import { areaData } from './testing/areaFixtures.ts';

// The fixture circle is centered at -93.25, 44.95; its area spans -93.3 to -93.2 and 44.9 to 45.
const area = areaData();
const circle = countCircle(area.circleCenter);
const routeArea = areaData({
  outline: {
    type: 'LineString',
    coordinates: [
      [-93.3, 44.9],
      [-93.2, 45],
    ],
  },
});

function trackingAt(lng: number, lat: number): LiveLocation {
  return { position: [lng, lat], isTracking: true, error: null };
}

test('reads inside, with its text, in the area before a fix settles', () => {
  assert.deepEqual(locationLine(trackingAt(-93.25, 44.95), area, circle, null), {
    text: 'In Area 12',
    tone: 'inside',
  });
});

test('reads inside in the circle of a route area', () => {
  assert.equal(locationLine(trackingAt(-93.25, 44.95), routeArea, countCircle(routeArea.circleCenter), null)?.tone, 'inside');
});

test('reads outside outside the area and outside the circle', () => {
  assert.equal(locationLine(trackingAt(-93.25, 45.03), area, circle, null)?.tone, 'outside');
  assert.equal(locationLine(trackingAt(-93.25, 45.1), area, circle, null)?.tone, 'outside');
});

test('takes the settled status over the latest fix', () => {
  const line = locationLine(trackingAt(-93.25, 44.95), area, circle, { kind: 'outside-circle' });
  assert.deepEqual(line, { text: 'Outside the circle', tone: 'outside' });
});

test('reads waiting while tracking has no fix yet', () => {
  const live: LiveLocation = { position: null, isTracking: true, error: null };
  assert.deepEqual(locationLine(live, area, circle, null), { text: 'Finding your location…', tone: 'waiting' });
});

test('reads error with the location problem, over the area status', () => {
  const problem = { text: 'Location is off.', steps: 'Allow it in settings.' };
  const live: LiveLocation = { position: [-93.25, 44.95], isTracking: true, error: problem };
  assert.deepEqual(locationLine(live, area, circle, { kind: 'outside-circle' }), { problem, tone: 'error' });
});

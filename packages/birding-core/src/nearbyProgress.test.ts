import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NOT_TRACKING, type LiveLocation } from './locationTracking.ts';
import type { LngLat } from './nearby.ts';
import { isHotspotsSkeletonShown, isSightingsSkeletonShown, nearbyProgressText } from './nearbyProgress.ts';

const CHOSEN_PLACE: LngLat = [-93.27, 44.98];
const BLOCKED: LiveLocation = { position: null, isTracking: false, error: { text: 'Location is blocked.', steps: 'Allow it in settings.' } };

test('with no origin and location off, asks for location', () => {
  assert.equal(
    nearbyProgressText(null, NOT_TRACKING, false),
    'Turn on location with the location button on the map to see what is nearby.'
  );
});

test('with no origin while tracking, says it is finding the location', () => {
  assert.equal(nearbyProgressText(null, { ...NOT_TRACKING, isTracking: true }, false), 'Finding your location…');
});

test('with no origin, shows the location error', () => {
  assert.equal(nearbyProgressText(null, BLOCKED, false), 'Location is blocked.');
});

test('with a chosen place and location blocked, says eBird data is loading', () => {
  assert.equal(nearbyProgressText(CHOSEN_PLACE, BLOCKED, true), 'Loading eBird data…');
});

test('with a chosen place and location off, shows nothing once loaded', () => {
  assert.equal(nearbyProgressText(CHOSEN_PLACE, NOT_TRACKING, false), null);
});

const NO_FAILURE = { error: null, keyProblem: null, hasNoSignal: false };
const FIRST_LOAD = { ...NO_FAILURE, isLoading: true, sightingsFetchedAt: null, hotspotsFetchedAt: null };
const REFRESH = { ...NO_FAILURE, isLoading: true, sightingsFetchedAt: 1_000, hotspotsFetchedAt: 1_000 };
const FAILED = { ...FIRST_LOAD, isLoading: false, error: 'eBird sent an error.' };
const RETRY_OFFLINE = { ...FIRST_LOAD, hasNoSignal: true };

test('Sightings shows placeholders during the first load', () => {
  assert.equal(isSightingsSkeletonShown(CHOSEN_PLACE, FIRST_LOAD), true);
});

test('Sightings shows no placeholders while a refresh runs over held rows', () => {
  assert.equal(isSightingsSkeletonShown(CHOSEN_PLACE, REFRESH), false);
});

test('Sightings shows placeholders while its first load runs after the hotspots arrive', () => {
  assert.equal(isSightingsSkeletonShown(CHOSEN_PLACE, { ...FIRST_LOAD, hotspotsFetchedAt: 1_000 }), true);
});

test('Sightings shows no placeholders while the hotspots load over held sightings', () => {
  assert.equal(isSightingsSkeletonShown(CHOSEN_PLACE, { ...FIRST_LOAD, sightingsFetchedAt: 1_000 }), false);
});

test('Sightings shows no placeholders after a failed load with nothing held', () => {
  assert.equal(isSightingsSkeletonShown(CHOSEN_PLACE, FAILED), false);
});

test('Sightings shows no placeholders while a retry runs after a failed load', () => {
  assert.equal(isSightingsSkeletonShown(CHOSEN_PLACE, { ...FAILED, isLoading: true }), false);
});

test('Sightings shows no placeholders while a retry runs with no signal', () => {
  assert.equal(isSightingsSkeletonShown(CHOSEN_PLACE, RETRY_OFFLINE), false);
});

test('Sightings shows no placeholders while a retry runs after a key problem', () => {
  assert.equal(isSightingsSkeletonShown(CHOSEN_PLACE, { ...FIRST_LOAD, keyProblem: 'rejected' }), false);
});

test('Sightings shows no placeholders while there is no origin', () => {
  assert.equal(isSightingsSkeletonShown(null, FIRST_LOAD), false);
});

test('Hotspots shows placeholders during the first load', () => {
  assert.equal(isHotspotsSkeletonShown(CHOSEN_PLACE, FIRST_LOAD), true);
});

test('Hotspots keeps placeholders while the sightings are not yet held', () => {
  assert.equal(isHotspotsSkeletonShown(CHOSEN_PLACE, { ...REFRESH, sightingsFetchedAt: null }), true);
});

test('Hotspots keeps placeholders while the hotspots are not yet held', () => {
  assert.equal(isHotspotsSkeletonShown(CHOSEN_PLACE, { ...REFRESH, hotspotsFetchedAt: null }), true);
});

test('Hotspots shows no placeholders while a refresh runs over held rows', () => {
  assert.equal(isHotspotsSkeletonShown(CHOSEN_PLACE, REFRESH), false);
});

test('Hotspots shows no placeholders after a failed load with nothing held', () => {
  assert.equal(isHotspotsSkeletonShown(CHOSEN_PLACE, FAILED), false);
});

test('Hotspots keeps held hotspots while the sightings retry after failing with no signal', () => {
  assert.equal(isHotspotsSkeletonShown(CHOSEN_PLACE, { ...RETRY_OFFLINE, hotspotsFetchedAt: 1_000 }), false);
});

test('Hotspots shows no placeholders while there is no origin', () => {
  assert.equal(isHotspotsSkeletonShown(null, FIRST_LOAD), false);
});

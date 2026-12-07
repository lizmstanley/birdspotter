import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NOT_TRACKING, type LiveLocation } from './locationTracking.ts';
import type { LngLat } from './nearby.ts';
import { isHotspotsSkeletonShown, isListShown, isSightingsSkeletonShown, nearbyProgressText } from './nearbyProgress.ts';

const CHOSEN_PLACE: LngLat = [-93.27, 44.98];
const BLOCKED: LiveLocation = { position: null, isTracking: false, error: { text: 'Location is blocked.', steps: 'Allow it in settings.' } };

const NO_FAILURE = { error: null, keyProblem: null, hasNoSignal: false };
const FIRST_LOAD = { ...NO_FAILURE, isLoading: true, sightingsFetchedAt: null, hotspotsFetchedAt: null };
const REFRESH = { ...NO_FAILURE, isLoading: true, sightingsFetchedAt: 1_000, hotspotsFetchedAt: 1_000 };
const FAILED = { ...FIRST_LOAD, isLoading: false, error: 'eBird sent an error.' };
const RETRY_OFFLINE = { ...FIRST_LOAD, hasNoSignal: true };
const NOTHING_ASKED = { ...FIRST_LOAD, isLoading: false };
const LOADED = { ...REFRESH, isLoading: false };

test('with nothing asked of eBird and location off, asks for location', () => {
  assert.equal(
    nearbyProgressText(null, NOT_TRACKING, NOTHING_ASKED),
    'Turn on location with the location button on the map to see what is nearby.'
  );
});

test('with no origin while tracking, says it is finding the location', () => {
  assert.equal(nearbyProgressText(null, { ...NOT_TRACKING, isTracking: true }, NOTHING_ASKED), 'Finding your location…');
});

test('with no origin, shows the location error', () => {
  assert.equal(nearbyProgressText(null, BLOCKED, LOADED), 'Location is blocked.');
});

test('with no origin, says eBird data is loading', () => {
  assert.equal(nearbyProgressText(null, NOT_TRACKING, FIRST_LOAD), 'Loading eBird data…');
});

test('with lists held and location off, says location adds distances', () => {
  assert.equal(
    nearbyProgressText(null, NOT_TRACKING, LOADED),
    'Turn on location with the location button on the map to see how far away each place is.'
  );
});

test('with lists held and location off, still says so once only the hotspots are held', () => {
  assert.equal(
    nearbyProgressText(null, NOT_TRACKING, { ...LOADED, sightingsFetchedAt: null }),
    'Turn on location with the location button on the map to see how far away each place is.'
  );
});

test('with no origin and a failed load with nothing held, leaves the failure to explain itself', () => {
  assert.equal(nearbyProgressText(null, NOT_TRACKING, FAILED), null);
});

test('with a chosen place and location blocked, says eBird data is loading', () => {
  assert.equal(nearbyProgressText(CHOSEN_PLACE, BLOCKED, FIRST_LOAD), 'Loading eBird data…');
});

test('with a chosen place and location off, shows nothing once loaded', () => {
  assert.equal(nearbyProgressText(CHOSEN_PLACE, NOT_TRACKING, LOADED), null);
});

test('lists show with no origin once eBird data is loading or held', () => {
  assert.equal(isListShown(null, FIRST_LOAD), true);
  assert.equal(isListShown(null, LOADED), true);
  assert.equal(isListShown(null, { ...LOADED, sightingsFetchedAt: null }), true);
});

test('lists stay hidden with no origin and nothing loading or held', () => {
  assert.equal(isListShown(null, NOTHING_ASKED), false);
  assert.equal(isListShown(null, FAILED), false);
});

test('lists show with an origin, as before any load', () => {
  assert.equal(isListShown(CHOSEN_PLACE, NOTHING_ASKED), true);
});

test('Sightings shows placeholders during the first load', () => {
  assert.equal(isSightingsSkeletonShown(FIRST_LOAD), true);
});

test('Sightings shows no placeholders while a refresh runs over held rows', () => {
  assert.equal(isSightingsSkeletonShown(REFRESH), false);
});

test('Sightings shows placeholders while its first load runs after the hotspots arrive', () => {
  assert.equal(isSightingsSkeletonShown({ ...FIRST_LOAD, hotspotsFetchedAt: 1_000 }), true);
});

test('Sightings shows no placeholders while the hotspots load over held sightings', () => {
  assert.equal(isSightingsSkeletonShown({ ...FIRST_LOAD, sightingsFetchedAt: 1_000 }), false);
});

test('Sightings shows no placeholders after a failed load with nothing held', () => {
  assert.equal(isSightingsSkeletonShown(FAILED), false);
});

test('Sightings shows no placeholders while a retry runs after a failed load', () => {
  assert.equal(isSightingsSkeletonShown({ ...FAILED, isLoading: true }), false);
});

test('Sightings shows no placeholders while a retry runs with no signal', () => {
  assert.equal(isSightingsSkeletonShown(RETRY_OFFLINE), false);
});

test('Sightings shows no placeholders while a retry runs after a key problem', () => {
  assert.equal(isSightingsSkeletonShown({ ...FIRST_LOAD, keyProblem: 'rejected' }), false);
});


test('Hotspots shows placeholders during the first load', () => {
  assert.equal(isHotspotsSkeletonShown(FIRST_LOAD), true);
});

test('Hotspots keeps placeholders while the sightings are not yet held', () => {
  assert.equal(isHotspotsSkeletonShown({ ...REFRESH, sightingsFetchedAt: null }), true);
});

test('Hotspots keeps placeholders while the hotspots are not yet held', () => {
  assert.equal(isHotspotsSkeletonShown({ ...REFRESH, hotspotsFetchedAt: null }), true);
});

test('Hotspots shows no placeholders while a refresh runs over held rows', () => {
  assert.equal(isHotspotsSkeletonShown(REFRESH), false);
});

test('Hotspots shows no placeholders after a failed load with nothing held', () => {
  assert.equal(isHotspotsSkeletonShown(FAILED), false);
});

test('Hotspots keeps held hotspots while the sightings retry after failing with no signal', () => {
  assert.equal(isHotspotsSkeletonShown({ ...RETRY_OFFLINE, hotspotsFetchedAt: 1_000 }), false);
});

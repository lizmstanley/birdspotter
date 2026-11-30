import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { GeolocateControl } from 'maplibre-gl';
import { startTracking } from '@birdspotter/birding-core/locationTracking.ts';
import { FakeLocationControl } from '@birdspotter/birding-core/testing/fakeLocationControl.ts';
import { waitForFirstFix, type FirstFixOutcome } from './nearMe.ts';

const PERMISSION_DENIED = 1;
const POSITION_UNAVAILABLE = 2;

function startWaiting() {
  const fake = new FakeLocationControl();
  const control = fake as unknown as GeolocateControl;
  startTracking(control);
  const outcomes: FirstFixOutcome[] = [];
  const stop = waitForFirstFix(control, (outcome) => outcomes.push(outcome));
  return { fake, outcomes, stop };
}

test('the first fix ends the wait as found, once', () => {
  const { fake, outcomes } = startWaiting();
  fake.locate(-93.1, 44.9);
  fake.locate(-93.2, 44.8);
  assert.deepEqual(outcomes, ['found']);
});

test('a refused location ends the wait as failed', () => {
  const { fake, outcomes } = startWaiting();
  fake.fail(PERMISSION_DENIED);
  assert.deepEqual(outcomes, ['failed']);
});

test('a location that cannot be found ends the wait as failed', () => {
  const { fake, outcomes } = startWaiting();
  fake.fail(POSITION_UNAVAILABLE);
  fake.locate(-93.1, 44.9);
  assert.deepEqual(outcomes, ['failed']);
});

test('turning location off with the map button ends the wait as failed', () => {
  const { fake, outcomes } = startWaiting();
  fake.trigger();
  assert.deepEqual(outcomes, ['failed']);
});

test('panning away keeps waiting for the fix', () => {
  const { fake, outcomes } = startWaiting();
  fake.panAway();
  assert.deepEqual(outcomes, []);
  fake.locate(-93.1, 44.9);
  assert.deepEqual(outcomes, ['found']);
});

test('stopping the wait ignores every later event', () => {
  const { fake, outcomes, stop } = startWaiting();
  stop();
  fake.locate(-93.1, 44.9);
  fake.fail(POSITION_UNAVAILABLE);
  fake.trigger();
  assert.deepEqual(outcomes, []);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FOLLOW_FIT_OPTIONS } from './followCamera.ts';

test('following moves the map without a flight and never zooms past 15', () => {
  assert.deepEqual(FOLLOW_FIT_OPTIONS, { maxZoom: 15, animate: false });
});

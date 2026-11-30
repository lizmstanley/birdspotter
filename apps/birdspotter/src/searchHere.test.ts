import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isCenterOnPoint, ON_POINT_TOLERANCE_PX } from './searchHere.ts';

const CENTER = { x: 200, y: 150 };

test('the center is on a point at the same spot', () => {
  assert.equal(isCenterOnPoint(CENTER, { x: 200, y: 150 }), true);
});

test('the center is on a point at exactly the tolerance', () => {
  assert.equal(isCenterOnPoint(CENTER, { x: 200, y: 150 - ON_POINT_TOLERANCE_PX }), true);
});

test('the center is on a point just inside the tolerance', () => {
  assert.equal(isCenterOnPoint(CENTER, { x: 200 + ON_POINT_TOLERANCE_PX - 1, y: 150 }), true);
});

test('the center is on a point just inside the tolerance on a diagonal', () => {
  const side = (ON_POINT_TOLERANCE_PX - 1) / Math.SQRT2;
  assert.equal(isCenterOnPoint(CENTER, { x: 200 - side, y: 150 + side }), true);
});

test('the center is off a point just past the tolerance', () => {
  assert.equal(isCenterOnPoint(CENTER, { x: 200, y: 150 + ON_POINT_TOLERANCE_PX + 1 }), false);
});

test('the center is off a point whose sides are each inside the tolerance but whose distance is past it', () => {
  const side = ON_POINT_TOLERANCE_PX - 1;
  assert.equal(isCenterOnPoint(CENTER, { x: 200 + side, y: 150 + side }), false);
});

test('the center is never on a point when there is none', () => {
  assert.equal(isCenterOnPoint(CENTER, null), false);
});

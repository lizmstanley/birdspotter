import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clampedIndex, steppedIndex } from './listPosition.ts';

test('clampedIndex keeps an index inside the list', () => {
  assert.equal(clampedIndex(2, 5), 2);
  assert.equal(clampedIndex(7, 5), 4);
  assert.equal(clampedIndex(-1, 5), 0);
});

test('clampedIndex gives 0 for an empty list', () => {
  assert.equal(clampedIndex(3, 0), 0);
});

test('steppedIndex moves one place each way', () => {
  assert.equal(steppedIndex(2, 1, 5), 3);
  assert.equal(steppedIndex(2, -1, 5), 1);
});

test('steppedIndex stops at the first and last item', () => {
  assert.equal(steppedIndex(0, -1, 5), 0);
  assert.equal(steppedIndex(4, 1, 5), 4);
});

test('steppedIndex steps back from the last item after the list got shorter', () => {
  assert.equal(steppedIndex(8, -1, 5), 3);
});

test('steppedIndex stays at 0 in a one-item or empty list', () => {
  assert.equal(steppedIndex(0, 1, 1), 0);
  assert.equal(steppedIndex(0, 1, 0), 0);
});

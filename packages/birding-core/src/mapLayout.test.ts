import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layoutButtonLook, toggledLayout } from './mapLayout.ts';

test('a full-window button in split gives its side the whole window', () => {
  assert.equal(toggledLayout('split', 'map'), 'map');
  assert.equal(toggledLayout('split', 'list'), 'list');
});

test('the full-window button of the side already full goes back to split', () => {
  assert.equal(toggledLayout('map', 'map'), 'split');
  assert.equal(toggledLayout('list', 'list'), 'split');
});

test('the other side button switches straight to that side', () => {
  assert.equal(toggledLayout('map', 'list'), 'list');
  assert.equal(toggledLayout('list', 'map'), 'map');
});

test('in split the map chevron points down and the lists chevron points up, the way the edge moves', () => {
  assert.deepEqual(layoutButtonLook('split', 'map'), { direction: 'down', label: 'Map only' });
  assert.deepEqual(layoutButtonLook('split', 'list'), { direction: 'up', label: 'Lists only' });
});

test('the chevron of the side already full points back toward the hidden side', () => {
  assert.deepEqual(layoutButtonLook('map', 'map'), { direction: 'up', label: 'Show the lists' });
  assert.deepEqual(layoutButtonLook('list', 'list'), { direction: 'down', label: 'Show the map' });
});

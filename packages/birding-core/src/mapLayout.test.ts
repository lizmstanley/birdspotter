import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toggledLayout } from './mapLayout.ts';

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

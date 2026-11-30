import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tabMarkerStyle } from './tabMarker.ts';

test('tabMarkerStyle sets the open tab and the tab count for the marker', () => {
  assert.deepEqual(tabMarkerStyle(2, 3), { '--birding-tab-index': 2, '--birding-tab-count': 3 });
});

test('tabMarkerStyle rejects a tab the row does not show', () => {
  for (const index of [-1, 2, 0.5]) {
    assert.throws(() => tabMarkerStyle(index, 2), { name: 'TabMarkerError' });
  }
});

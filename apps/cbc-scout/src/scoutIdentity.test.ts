import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CBC_SCOUT, CBC_SCOUT_CREDITS } from './scoutIdentity.ts';

test('tracking and settings stay under the keys counters already have saved', () => {
  assert.equal(CBC_SCOUT.trackingStorageKey, 'cbc_scout_tracking');
  assert.equal(CBC_SCOUT.settingsStorageKey, 'cbc_scout_settings');
});

test("About credits eBird, iNaturalist, Audubon's circle data, and the map, and no place search CBC Scout never runs", () => {
  assert.deepEqual(
    CBC_SCOUT_CREDITS.map((credit) => credit.source),
    ['ebird', 'inaturalist', 'christmas-bird-count', 'map']
  );
});

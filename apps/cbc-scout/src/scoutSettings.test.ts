import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultSettings, writeSettings } from '@birdspotter/birding-core/settings.ts';
import { MemoryStorage } from '@birdspotter/birding-core/testing/memoryStorage.ts';
import { readScoutSettings, type ScoutSettings } from './scoutSettings.ts';

const KEY = 'test_scout_settings';
const DEFAULT_SETTINGS = defaultSettings('mi');
const SCOUT_DEFAULTS = { isEdgeCueOn: true, isRouteShown: true, isLocationShown: true };

test("turns CBC Scout's own settings on for settings saved before they existed", () => {
  const storage = new MemoryStorage();
  storage.setItem(KEY, JSON.stringify({ refreshMinutes: 60, backDays: 3 }));
  assert.deepEqual(readScoutSettings(storage, KEY, 'mi'), {
    ...DEFAULT_SETTINGS,
    refreshMinutes: 60,
    backDays: 3,
    ...SCOUT_DEFAULTS,
  });
});

test('keeps each of its own settings off once saved off, alongside the shared settings', () => {
  const storage = new MemoryStorage();
  const choices = [
    { isEdgeCueOn: false, isRouteShown: true, isLocationShown: true },
    { isEdgeCueOn: true, isRouteShown: false, isLocationShown: true },
    { isEdgeCueOn: true, isRouteShown: true, isLocationShown: false },
  ];
  const saved: ScoutSettings[] = choices.map((choice) => ({ ...DEFAULT_SETTINGS, backDays: 14, ...choice }));
  const read = saved.map((settings) => {
    writeSettings(storage, KEY, settings);
    return readScoutSettings(storage, KEY, 'mi');
  });
  assert.deepEqual(read, saved);
});

test('turns its own settings on when a saved value is not a boolean or the settings are unreadable', () => {
  const storage = new MemoryStorage();
  storage.setItem(KEY, JSON.stringify({ isEdgeCueOn: 'no', isRouteShown: 0, isLocationShown: null }));
  const { isEdgeCueOn, isRouteShown, isLocationShown } = readScoutSettings(storage, KEY, 'mi');
  storage.setItem(KEY, '{not json');
  const unreadable = readScoutSettings(storage, KEY, 'mi');
  assert.deepEqual(
    [
      { isEdgeCueOn, isRouteShown, isLocationShown },
      {
        isEdgeCueOn: unreadable.isEdgeCueOn,
        isRouteShown: unreadable.isRouteShown,
        isLocationShown: unreadable.isLocationShown,
      },
    ],
    [SCOUT_DEFAULTS, SCOUT_DEFAULTS]
  );
});

test('turns its own settings on with no storage', () => {
  const { isEdgeCueOn, isRouteShown, isLocationShown } = readScoutSettings(null, KEY, 'mi');
  assert.deepEqual({ isEdgeCueOn, isRouteShown, isLocationShown }, SCOUT_DEFAULTS);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultSettings, writeSettings } from '@birdspotter/birding-core/settings.ts';
import { MemoryStorage } from '@birdspotter/birding-core/testing/memoryStorage.ts';
import { readScoutSettings, type ScoutSettings } from './scoutSettings.ts';

const KEY = 'test_scout_settings';
const DEFAULT_SETTINGS = defaultSettings('mi');
const SCOUT_DEFAULTS = {
  isEdgeCueOn: true,
  isRouteShown: true,
  isHabitatSpotsShown: true,
  isLocationShown: true,
  isEffortTrackingOn: true,
  isEffortIntroSeen: false,
};
const OWN_FIELDS = Object.keys(SCOUT_DEFAULTS) as readonly (keyof typeof SCOUT_DEFAULTS)[];

function ownSettings(settings: ScoutSettings): typeof SCOUT_DEFAULTS {
  return Object.fromEntries(OWN_FIELDS.map((field) => [field, settings[field]])) as typeof SCOUT_DEFAULTS;
}

test("gives CBC Scout's own settings their defaults for settings saved before they existed", () => {
  const storage = new MemoryStorage();
  storage.setItem(KEY, JSON.stringify({ refreshMinutes: 60, backDays: 3 }));
  assert.deepEqual(readScoutSettings(storage, KEY, 'mi'), {
    ...DEFAULT_SETTINGS,
    refreshMinutes: 60,
    backDays: 3,
    ...SCOUT_DEFAULTS,
  });
});

test('keeps each of its own settings once saved away from its default, alongside the shared settings', () => {
  const storage = new MemoryStorage();
  const choices = OWN_FIELDS.map((field) => ({ ...SCOUT_DEFAULTS, [field]: !SCOUT_DEFAULTS[field] }));
  const saved: ScoutSettings[] = choices.map((choice) => ({ ...DEFAULT_SETTINGS, backDays: 14, ...choice }));
  const read = saved.map((settings) => {
    writeSettings(storage, KEY, settings);
    return readScoutSettings(storage, KEY, 'mi');
  });
  assert.deepEqual(read, saved);
});

test('gives its own settings their defaults when a saved value is not a boolean or the settings are unreadable', () => {
  const storage = new MemoryStorage();
  storage.setItem(
    KEY,
    JSON.stringify({
      isEdgeCueOn: 'no',
      isRouteShown: 0,
      isLocationShown: null,
      isEffortTrackingOn: 'off',
      isEffortIntroSeen: 1,
    })
  );
  const notBoolean = ownSettings(readScoutSettings(storage, KEY, 'mi'));
  storage.setItem(KEY, '{not json');
  const unreadable = ownSettings(readScoutSettings(storage, KEY, 'mi'));
  assert.deepEqual([notBoolean, unreadable], [SCOUT_DEFAULTS, SCOUT_DEFAULTS]);
});

test('gives its own settings their defaults with no storage', () => {
  assert.deepEqual(ownSettings(readScoutSettings(null, KEY, 'mi')), SCOUT_DEFAULTS);
});

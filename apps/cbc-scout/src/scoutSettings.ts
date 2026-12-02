import type { DistanceUnit } from '@birdspotter/birding-core/distanceUnit.ts';
import { readSettings, type BirdingSettings } from '@birdspotter/birding-core/settings.ts';
import type { KeyValueStorage } from '@birdspotter/birding-core/storage.ts';

export interface ScoutSettings extends BirdingSettings {
  /** Buzz or beep when the counter crosses into or out of their area or the circle. */
  readonly isEdgeCueOn: boolean;
  /** Draw the count's route on the map. */
  readonly isRouteShown: boolean;
  /** Show the location dot, its accuracy circle, and the location button, and keep the map on the counter. */
  readonly isLocationShown: boolean;
}

type ScoutOwnSettings = Omit<ScoutSettings, keyof BirdingSettings>;

/** All on, so a counter who never opens Settings gets the cue and the full map. */
const DEFAULT_SCOUT_SETTINGS: ScoutOwnSettings = { isEdgeCueOn: true, isRouteShown: true, isLocationShown: true };

function readSaved(storage: KeyValueStorage | null, storageKey: string): Readonly<Record<string, unknown>> {
  try {
    const saved: unknown = JSON.parse(storage?.getItem(storageKey) ?? 'null');
    return typeof saved === 'object' && saved !== null ? { ...saved } : {};
  } catch {
    return {};
  }
}

function readFlag(saved: Readonly<Record<string, unknown>>, field: keyof ScoutOwnSettings): boolean {
  const value = saved[field];
  return typeof value === 'boolean' ? value : DEFAULT_SCOUT_SETTINGS[field];
}

/**
 * The core's settings and CBC Scout's own, saved together under one key; the core's `writeSettings` saves every field.
 * @param localeUnit the unit to use when none is saved
 * @returns the saved settings, with the default for any value that is missing or unreadable
 */
export function readScoutSettings(
  storage: KeyValueStorage | null,
  storageKey: string,
  localeUnit: DistanceUnit
): ScoutSettings {
  const saved = readSaved(storage, storageKey);
  return {
    ...readSettings(storage, storageKey, localeUnit),
    isEdgeCueOn: readFlag(saved, 'isEdgeCueOn'),
    isRouteShown: readFlag(saved, 'isRouteShown'),
    isLocationShown: readFlag(saved, 'isLocationShown'),
  };
}

import type { SiblingApp } from '@birdspotter/birding-core/About.tsx';
import type { BirdingApp } from '@birdspotter/birding-core/birdingApp.ts';
import {
  EBIRD_CREDIT,
  INATURALIST_CREDIT,
  MAP_CREDIT,
  PLACE_SEARCH_CREDIT,
  type DataCredit,
} from '@birdspotter/birding-core/dataCredits.ts';

/** Birders' phones keep state under these keys, so renaming one loses it. */
export const BIRDSPOTTER: BirdingApp = {
  name: 'Birdspotter',
  trackingStorageKey: 'lgb_tracking',
  settingsStorageKey: 'lgb_settings',
};

/** Set once the person leaves the first screen, so it never shows again. */
export const FIRST_RUN_DONE_STORAGE_KEY = 'lgb_first_run_done';

export const CBC_SCOUT_SIBLING: SiblingApp = {
  name: 'CBC Scout',
  url: 'https://lizstanley.com/birdspotter/cbc/scout/',
};

/** Every source Birdspotter shows data from, for About. */
export const BIRDSPOTTER_CREDITS: readonly DataCredit[] = [EBIRD_CREDIT, INATURALIST_CREDIT, MAP_CREDIT, PLACE_SEARCH_CREDIT];

import type { SiblingApp } from '@birdspotter/birding-core/About.tsx';
import { CBC_DATA_CREDIT } from '@birdspotter/birding-core/audubonCircles.ts';
import type { BirdingApp } from '@birdspotter/birding-core/birdingApp.ts';
import { EBIRD_CREDIT, INATURALIST_CREDIT, MAP_CREDIT, type DataCredit } from '@birdspotter/birding-core/dataCredits.ts';

/** Counters' phones already hold state under these keys, so renaming one loses it. */
export const CBC_SCOUT: BirdingApp = {
  name: 'CBC Scout',
  trackingStorageKey: 'cbc_scout_tracking',
  settingsStorageKey: 'cbc_scout_settings',
};

export const BIRDSPOTTER_SIBLING: SiblingApp = {
  name: 'Birdspotter',
  url: 'https://lizstanley.com/birdspotter/app/',
};

/** Every source CBC Scout shows data from, for About. */
export const CBC_SCOUT_CREDITS: readonly DataCredit[] = [EBIRD_CREDIT, INATURALIST_CREDIT, CBC_DATA_CREDIT, MAP_CREDIT];

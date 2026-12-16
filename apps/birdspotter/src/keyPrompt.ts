/** What the Sightings tab shows in place of the eBird lists while there is no eBird key. */
export interface SightingsKeyPrompt {
  readonly text: string;
  /** iNaturalist sightings are hidden, so the prompt offers to show them; it then stands alone, with nothing to list. */
  readonly isInatOffered: boolean;
}

export const KEY_ADDS_TEXT = 'A free eBird key adds far more sightings, notable and rare birds, and hotspots.';

export const HOTSPOTS_KEY_TEXT = `Hotspots come from eBird. ${KEY_ADDS_TEXT}`;

export const NO_SIGHTINGS_TEXT =
  'Birdspotter shows no sightings until you turn on iNaturalist sightings or add an eBird key.';

const WITH_INAT: SightingsKeyPrompt = {
  text: `${KEY_ADDS_TEXT} Until you add one, Birdspotter shows iNaturalist sightings.`,
  isInatOffered: false,
};

const WITHOUT_INAT: SightingsKeyPrompt = {
  text: `${NO_SIGHTINGS_TEXT} ${KEY_ADDS_TEXT}`,
  isInatOffered: true,
};

/** @returns the Sightings tab's key prompt, or null when a key is saved */
export function sightingsKeyPrompt(hasKey: boolean, isInatShown: boolean): SightingsKeyPrompt | null {
  if (hasKey) return null;
  return isInatShown ? WITH_INAT : WITHOUT_INAT;
}

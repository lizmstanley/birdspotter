import type { AudubonCircleResult } from '@birdspotter/birding-core/audubonCircles.ts';
import { fromMiles } from '@birdspotter/birding-core/distanceUnit.ts';

export const NO_SIGNAL_SEARCH_MESSAGE = 'Searching for a circle needs a signal. Try again when you have one.';

/** Circles are 15 miles across, and a counter may drive to one. */
export const NEAR_ME_MILES = 50;

export const FINDING_LOCATION_NEAR_MESSAGE = 'Still finding your location. Try again in a moment.';

export const NO_LOCATION_NEAR_MESSAGE =
  'Circles near me needs your location. Turn location on with the location button on the map, or search by code or name.';

/** The search finds nothing both when no circle matches and when Audubon's circle map cannot be reached. */
export function noCirclesMessage(isOnline: boolean): string {
  if (!isOnline) return NO_SIGNAL_SEARCH_MESSAGE;
  return 'No circle matched. Try the circle code, such as MNMI, or a word from its name. With a weak signal, try again.';
}

export const NEAR_ME_KM = Math.round(fromMiles(NEAR_ME_MILES, 'km'));

/** The nearby search finds nothing both when no circle is near and when Audubon's circle map cannot be reached. */
export function noCirclesNearMessage(isOnline: boolean): string {
  if (!isOnline) return NO_SIGNAL_SEARCH_MESSAGE;
  return `No circle within ${NEAR_ME_MILES} miles (${NEAR_ME_KM} km). Search by code or name. With a weak signal, try again.`;
}

export function circleResultLabel({ code, name, state }: Pick<AudubonCircleResult, 'code' | 'name' | 'state'>): string {
  return state ? `${name}, ${state} (${code})` : `${name} (${code})`;
}

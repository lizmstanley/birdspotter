import type { AudubonCircleResult } from '@birdspotter/birding-core/audubonCircles.ts';
import { describeError } from '@birdspotter/birding-core/describeError.ts';
import { fromMiles } from '@birdspotter/birding-core/distanceUnit.ts';
import { AudubonCircleListError } from '@birdspotter/birding-core/errors.ts';

/** Circles are 15 miles across, and a counter may drive to one. */
export const NEAR_ME_MILES = 50;

export const NEAR_ME_KM = Math.round(fromMiles(NEAR_ME_MILES, 'km'));

export const FINDING_LOCATION_NEAR_MESSAGE = 'Still finding your location. Try again in a moment.';

export const NO_LOCATION_NEAR_MESSAGE =
  'Circles near me needs your location. Turn location on with the location button on the map, or search by code or name.';

export const NO_CIRCLES_MESSAGE = 'No circle matched. Try the circle code, such as MNMI, or a word from its name.';

export const NO_CIRCLES_NEAR_MESSAGE = `No circle within ${NEAR_ME_MILES} miles (${NEAR_ME_KM} km). Search by code or name.`;

export const NO_SIGNAL_LIST_MESSAGE =
  "Audubon's circle list downloads the first time you search, which needs a signal. Try again when you have one.";

/** The list is kept on the phone after its first download, so a list that fails with no signal was never saved. */
export function circleSearchFailedMessage(error: unknown, isOnline: boolean): string {
  if (error instanceof AudubonCircleListError && !isOnline) return NO_SIGNAL_LIST_MESSAGE;
  return describeError(error);
}

export function circleResultLabel({ code, name, state }: Pick<AudubonCircleResult, 'code' | 'name' | 'state'>): string {
  return state ? `${name}, ${state} (${code})` : `${name} (${code})`;
}

import type { AudubonCircleResult } from '@birdspotter/birding-core/audubonCircles.ts';

export const NO_SIGNAL_SEARCH_MESSAGE = 'Searching for a circle needs a signal. Try again when you have one.';

/** The search finds nothing both when no circle matches and when Audubon's circle map cannot be reached. */
export function noCirclesMessage(isOnline: boolean): string {
  if (!isOnline) return NO_SIGNAL_SEARCH_MESSAGE;
  return 'No circle matched. Try the circle code, such as MNMI, or a word from its name. With a weak signal, try again.';
}

export function circleResultLabel({ code, name, state }: Pick<AudubonCircleResult, 'code' | 'name' | 'state'>): string {
  return state ? `${name}, ${state} (${code})` : `${name} (${code})`;
}

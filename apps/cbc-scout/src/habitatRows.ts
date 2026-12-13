import { sortNearby, type LngLat, type NearbyRow } from '@birdspotter/birding-core/nearby.ts';
import type { MicrohabitatSpot, MicrohabitatTarget } from './microhabitats.ts';

/** How many birds a spot's map popup names; the rest wait in its Habitats row. */
export const POPUP_TARGET_LIMIT = 3;

/** @returns the spots nearest first from `position`, or by name with no position */
export function habitatRows(
  spots: readonly MicrohabitatSpot[],
  position: LngLat | null
): NearbyRow<MicrohabitatSpot>[] {
  const byName = [...spots].sort((a, b) => a.name.localeCompare(b.name));
  return sortNearby(byName, position, null);
}

/** @returns the popup's bird line: the first few names, then how many more the row has, or null with none */
export function popupTargetsText(targets: readonly MicrohabitatTarget[]): string | null {
  if (targets.length === 0) return null;
  const names = targets.slice(0, POPUP_TARGET_LIMIT).map((target) => target.species).join(', ');
  const moreCount = targets.length - POPUP_TARGET_LIMIT;
  return moreCount > 0 ? `Look for: ${names}, and ${moreCount} more` : `Look for: ${names}`;
}

/** @returns the target's labeled weather fit, effort fit, and owl window, leaving out any the file gave no text for */
export function targetFitNotes(target: MicrohabitatTarget): readonly string[] {
  const notes: readonly (readonly [string, string])[] = [
    ['Weather', target.weatherFit],
    ['Effort', target.effortFit],
    ['Owl window', target.owlWindow],
  ];
  return notes.filter(([, text]) => text.trim() !== '').map(([label, text]) => `${label}: ${text}`);
}

import { KM_PER_MILE } from '@birdspotter/birding-core/distanceUnit.ts';
import { distanceMiles } from '@birdspotter/birding-core/nearby.ts';

// eBird searches 1 to 50 km. Rounding inward keeps the drawn circle inside what eBird searched.
export const MIN_DRAWN_RADIUS_MILES = Math.ceil(100 / KM_PER_MILE) / 100;
export const MAX_DRAWN_RADIUS_MILES = Math.floor(5000 / KM_PER_MILE) / 100;

export interface DrawnPoint {
  readonly lat: number;
  readonly lng: number;
}

export function roundedCenter({ lat, lng }: DrawnPoint): DrawnPoint {
  return { lat: Number(lat.toFixed(5)), lng: Number(lng.toFixed(5)) };
}

/** @returns miles from center to edge, clamped to the eBird search range, to 2 decimals */
export function drawnRadiusMiles(center: DrawnPoint, edge: DrawnPoint): number {
  const miles = distanceMiles([center.lng, center.lat], [edge.lng, edge.lat]);
  const rounded = Number(miles.toFixed(2));
  return Math.min(MAX_DRAWN_RADIUS_MILES, Math.max(MIN_DRAWN_RADIUS_MILES, rounded));
}

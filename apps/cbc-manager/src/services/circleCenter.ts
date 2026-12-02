import { isLatitude, isLongitude } from '@birdspotter/birding-core/coordinates.ts';

/** @returns the typed center, or null when either value is blank, not a number, or out of range */
export function parseCircleCenter(latText: string, lngText: string): { lat: number; lng: number } | null {
  if (!latText.trim() || !lngText.trim()) return null;
  const lat = Number(latText);
  const lng = Number(lngText);
  return isLatitude(lat) && isLongitude(lng) ? { lat, lng } : null;
}

export type TypedCoordinates =
  | { readonly kind: 'point'; readonly lat: number; readonly lng: number }
  | { readonly kind: 'out-of-range' }
  | { readonly kind: 'not-coordinates' };

const DECIMAL_PAIR = /^\s*([+-]?\d+(?:\.\d+)?)\s*(?:,\s*|\s+)([+-]?\d+(?:\.\d+)?)\s*$/;

/** Reads "lat, lng", "lat lng", or "lat,lng" in decimal degrees, latitude first, rounded to 5 decimals. */
export function parseTypedCoordinates(text: string): TypedCoordinates {
  const match = DECIMAL_PAIR.exec(text);
  if (!match) return { kind: 'not-coordinates' };
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (!isLatitude(lat) || !isLongitude(lng)) return { kind: 'out-of-range' };
  return { kind: 'point', lat: Number(lat.toFixed(5)), lng: Number(lng.toFixed(5)) };
}

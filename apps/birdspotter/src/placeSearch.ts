import { describeError } from '@birdspotter/birding-core/describeError.ts';
import { PlaceSearchRequestError, UnexpectedResponseError } from '@birdspotter/birding-core/errors.ts';
import { isRequestFailure } from '@birdspotter/birding-core/http.ts';
import type { LngLat } from '@birdspotter/birding-core/nearby.ts';
import type { FoundPlace } from '@birdspotter/birding-core/placeSearch.ts';

export const NO_SIGNAL_PLACE_MESSAGE = 'Place search needs a signal. Try again when you have one.';

export const UNANSWERED_PLACE_MESSAGE = "OpenStreetMap's place search did not answer. Try again in a minute.";

export const UNREADABLE_PLACE_MESSAGE = "OpenStreetMap's place search sent an answer Birdspotter can't read. Try again later.";

/** Nominatim's usage policy allows about one request a second. */
export const PLACE_SEARCH_GAP_MS = 1000;

/** @returns how long to wait before the next search so it keeps the gap after the last one sent; 0 for none */
export function placeSearchWaitMs(lastSentAt: number | null, now: number): number {
  return lastSentAt === null ? 0 : Math.max(0, lastSentAt + PLACE_SEARCH_GAP_MS - now);
}

export function noPlacesMessage(query: string): string {
  return `No place matched “${query.trim()}”. Try a town, park, or address.`;
}

/** The current place stays after a failed search, so the message names only the search. */
export function placeSearchFailedMessage(error: unknown, isOnline: boolean): string {
  if (!isOnline) return NO_SIGNAL_PLACE_MESSAGE;
  if (error instanceof PlaceSearchRequestError || isRequestFailure(error)) return UNANSWERED_PLACE_MESSAGE;
  if (error instanceof UnexpectedResponseError) return UNREADABLE_PLACE_MESSAGE;
  return describeError(error);
}

/**
 * The name, then the town, then the state, or the country for a place with no state, each left out when the name
 * already holds it. The town tells apart two addresses on same-named streets.
 */
export function placeLabel(place: FoundPlace): string {
  const parts = place.name.split(', ');
  for (const extra of [place.shortName, place.state ?? place.country]) {
    if (extra && !parts.includes(extra)) parts.push(extra);
  }
  return parts.join(', ');
}

export function placeLngLat(place: FoundPlace): LngLat {
  return [place.lng, place.lat];
}

const MILES_PER_DEGREE_LATITUDE = 69;
/** Web Mercator, the map's projection, ends short of the poles. */
const MAP_EDGE_LATITUDE = 85;

/**
 * @returns the box the search radius around the place fits in, as [[west, south], [east, north]]; null when the box
 * runs past the map's top or bottom edge, where the map can only center on the place
 */
export function placeBounds([lng, lat]: LngLat, radiusMiles: number): [[number, number], [number, number]] | null {
  const latDelta = radiusMiles / MILES_PER_DEGREE_LATITUDE;
  if (Math.abs(lat) + latDelta > MAP_EDGE_LATITUDE) return null;
  const lngDelta = latDelta / Math.cos((lat * Math.PI) / 180);
  return [
    [lng - lngDelta, lat - latDelta],
    [lng + lngDelta, lat + latDelta],
  ];
}

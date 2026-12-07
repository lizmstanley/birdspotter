import {
  MIN_CIRCLE_SEARCH_LENGTH,
  searchAudubonCircles,
  withAudubonPageDetails,
  type AudubonCircleResult,
} from '@birdspotter/birding-core/audubonCircles.ts';
import { PlaceSearchRequestError } from '@birdspotter/birding-core/errors.ts';
import { searchPlaces, type FoundPlace } from '@birdspotter/birding-core/placeSearch.ts';

export interface PlaceResult {
  code: string;
  name: string;
  state: string;
  lat: number;
  lng: number;
  source: 'osm';
  joinUrl: string;
}

export type CircleSearchResult = AudubonCircleResult | PlaceResult;

async function searchPlaceResults(query: string): Promise<PlaceResult[]> {
  let places: FoundPlace[];
  try {
    places = await searchPlaces(query);
  } catch (err) {
    if (err instanceof PlaceSearchRequestError) return [];
    throw err;
  }

  return places.map((place, idx) => {
    const state = place.state ?? '';
    const codePrefix = (state.slice(0, 2) || 'US').toUpperCase();
    const codeSuffix = place.shortName.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() || `${idx + 1}`;
    return {
      code: `${codePrefix}${codeSuffix}`,
      name: place.name,
      state,
      lat: place.lat,
      lng: place.lng,
      source: 'osm',
      joinUrl: 'https://cbc.audubon.org/en/join',
    };
  });
}

/** Audubon circles, or OpenStreetMap places when Audubon has no match. */
export async function searchCircles(query: string): Promise<CircleSearchResult[]> {
  if (query.trim().length < MIN_CIRCLE_SEARCH_LENGTH) return [];
  const circles = await searchAudubonCircles(query);
  if (circles.length > 0) return circles;

  // A place result still lets the user start a circle when Audubon has no match.
  return searchPlaceResults(query);
}

/** Adds the Audubon circle page details to a circle; returns a place unchanged. */
export async function withCirclePageDetails(result: CircleSearchResult): Promise<CircleSearchResult> {
  return result.source === 'audubon' ? withAudubonPageDetails(result) : result;
}

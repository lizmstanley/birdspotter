import {
  MIN_CIRCLE_SEARCH_LENGTH,
  searchAudubonCircles,
  withAudubonPageDetails,
  type AudubonCircleResult,
} from '@birdspotter/birding-core/audubonCircles.ts';
import { isLatitude, isLongitude } from '@birdspotter/birding-core/coordinates.ts';
import { UnexpectedResponseError } from '@birdspotter/birding-core/errors.ts';
import { FETCH_TIMEOUT_MS, isRecord } from '@birdspotter/birding-core/http.ts';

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

interface NominatimPlace {
  display_name: string;
  lat: string;
  lon: string;
  address?: Record<string, unknown>;
}

function isNominatimPlace(value: unknown): value is NominatimPlace {
  return (
    isRecord(value) &&
    typeof value.display_name === 'string' &&
    typeof value.lat === 'string' &&
    typeof value.lon === 'string' &&
    isLatitude(Number(value.lat)) &&
    isLongitude(Number(value.lon)) &&
    (value.address === undefined || isRecord(value.address))
  );
}

function addressText(place: NominatimPlace, key: string): string | undefined {
  const value = place.address?.[key];
  return typeof value === 'string' && value ? value : undefined;
}

async function searchNominatimPlaces(query: string): Promise<PlaceResult[]> {
  const url =
    'https://nominatim.openstreetmap.org/search?format=json&limit=6&addressdetails=1&q=' +
    encodeURIComponent(query.trim());
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) return [];
  const data: unknown = await res.json();
  if (!Array.isArray(data) || !data.every(isNominatimPlace)) {
    throw new UnexpectedResponseError('nominatim', 'search');
  }

  return data.map((item, idx) => {
    const shortName =
      addressText(item, 'city') ??
      addressText(item, 'town') ??
      addressText(item, 'village') ??
      item.display_name.split(',')[0];
    const state = addressText(item, 'state') ?? '';
    const codePrefix = (state.slice(0, 2) || 'US').toUpperCase();
    const codeSuffix = shortName.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() || `${idx + 1}`;
    return {
      code: `${codePrefix}${codeSuffix}`,
      name: item.display_name.split(',').slice(0, 2).join(', '),
      state,
      lat: Number(Number(item.lat).toFixed(5)),
      lng: Number(Number(item.lon).toFixed(5)),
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
  return searchNominatimPlaces(query);
}

/** Adds the Audubon circle page details to a circle; returns a place unchanged. */
export async function withCirclePageDetails(result: CircleSearchResult): Promise<CircleSearchResult> {
  return result.source === 'audubon' ? withAudubonPageDetails(result) : result;
}

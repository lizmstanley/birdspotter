import { isLatitude, isLongitude } from './coordinates.ts';
import { PlaceSearchRequestError, UnexpectedResponseError } from './errors.ts';
import { FETCH_TIMEOUT_MS, isRecord } from './http.ts';

/** Nominatim's usage policy allows no search as you type, so callers search only on submit and only past this length. */
export const MIN_PLACE_SEARCH_LENGTH = 2;

const MAX_PLACES = 6;

export const NOMINATIM_SITE_URL = 'https://nominatim.openstreetmap.org';

export interface FoundPlace {
  /** The first two parts of the full place name, such as "Isabella, Lake County". */
  readonly name: string;
  /** The city, town, or village, else the first part of the full name. */
  readonly shortName: string;
  readonly state: string | null;
  readonly country: string | null;
  readonly lat: number;
  readonly lng: number;
}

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

function addressText(place: NominatimPlace, key: string): string | null {
  const value = place.address?.[key];
  return typeof value === 'string' && value ? value : null;
}

function foundPlace(item: NominatimPlace): FoundPlace {
  const nameParts = item.display_name.split(',').map((part) => part.trim());
  return {
    name: nameParts.slice(0, 2).join(', '),
    shortName: addressText(item, 'city') ?? addressText(item, 'town') ?? addressText(item, 'village') ?? nameParts[0],
    state: addressText(item, 'state'),
    country: addressText(item, 'country'),
    lat: Number(Number(item.lat).toFixed(5)),
    lng: Number(Number(item.lon).toFixed(5)),
  };
}

/**
 * Looks up places by name with OpenStreetMap's Nominatim.
 * @returns the matches, best first; none, with no request sent, when the query is under `MIN_PLACE_SEARCH_LENGTH`
 * @throws PlaceSearchRequestError when Nominatim answers with an error status
 * @throws UnexpectedResponseError when the answer is not a list of places
 */
export async function searchPlaces(query: string): Promise<FoundPlace[]> {
  const text = query.trim();
  if (text.length < MIN_PLACE_SEARCH_LENGTH) return [];
  const url =
    `${NOMINATIM_SITE_URL}/search?format=json&limit=${MAX_PLACES}&addressdetails=1&q=` +
    encodeURIComponent(text);
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new PlaceSearchRequestError(res.status);
  const data: unknown = await res.json();
  if (!Array.isArray(data) || !data.every(isNominatimPlace)) {
    throw new UnexpectedResponseError('nominatim', 'search');
  }
  return data.map(foundPlace);
}

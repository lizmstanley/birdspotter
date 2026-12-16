/**
 * Reads a circle's area outlines, which Audubon calls sectors, from the CBC data server. The server reads them from the
 * circle's Audubon page and sends GeoJSON with each sector's ID, name, and outline only; sectors with no outline are
 * left out.
 */
import { CBC_DATA_URL } from '@birdspotter/birding-core/audubonCircleList.ts';
import { FETCH_TIMEOUT_MS, isRequestFailure } from '@birdspotter/birding-core/http.ts';
import {
  AudubonSectorsDuplicateCodeError,
  AudubonSectorsRateLimitedError,
  AudubonSectorsRequestError,
  AudubonSectorsUnreachableError,
} from './errors.ts';
import { parseGeoJsonText, type ParsedAreaBoundary } from './kmlParser.ts';

const CIRCLE_CODE = /^[A-Z0-9]{2,8}$/;
const RETRY_AFTER_SECONDS = /^\d+$/;
const TOO_MANY_REQUESTS_STATUS = 429;
const NOT_FOUND_STATUS = 404;

/**
 * @returns the circle's outlined sectors as area boundaries, in Audubon's order; empty when the code is malformed or
 *   Audubon has no such circle or no outlined sector
 * @throws AudubonSectorsRateLimitedError when the server asks this network to wait
 * @throws AudubonSectorsRequestError when the request fails with any other status than 404
 * @throws AudubonSectorsUnreachableError when the request or its body fails or times out
 * @throws AudubonSectorsDuplicateCodeError when two sectors' names give the same area code
 * @throws InvalidGeoJsonError or InvalidCoordinatesError when the answer is not usable GeoJSON
 */
export async function fetchAudubonAreas(code: string): Promise<ParsedAreaBoundary[]> {
  const normalized = code.trim().toUpperCase();
  if (!CIRCLE_CODE.test(normalized)) return [];
  const text = await fetchSectorsText(normalized);
  if (text === null) return [];
  const areas = parseGeoJsonText(text);
  const duplicates = duplicateCodes(areas);
  if (duplicates.length > 0) throw new AudubonSectorsDuplicateCodeError(normalized, duplicates);
  return areas;
}

// Saving upserts by area code, so a second sector with the same code would replace the first one's outline.
function duplicateCodes(areas: readonly ParsedAreaBoundary[]): string[] {
  const codes = areas.map((area) => area.code.toUpperCase());
  return [...new Set(codes.filter((code, i) => codes.indexOf(code) !== i))];
}

async function fetchSectorsText(code: string): Promise<string | null> {
  try {
    const res = await fetch(`${CBC_DATA_URL}/circles/${code}/sectors`, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (res.status === NOT_FOUND_STATUS) return null;
    if (res.status === TOO_MANY_REQUESTS_STATUS) {
      throw new AudubonSectorsRateLimitedError(code, retryAfterSeconds(res.headers.get('Retry-After')));
    }
    if (!res.ok) throw new AudubonSectorsRequestError(code, res.status);
    return await res.text();
  } catch (err) {
    if (isRequestFailure(err)) throw new AudubonSectorsUnreachableError(code, err);
    throw err;
  }
}

// Retry-After may also be an HTTP date; the server sends seconds, so a date reads as no named wait.
function retryAfterSeconds(header: string | null): number | null {
  const value = header?.trim() ?? '';
  return RETRY_AFTER_SECONDS.test(value) ? Number(value) : null;
}

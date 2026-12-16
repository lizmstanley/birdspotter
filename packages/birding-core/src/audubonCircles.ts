import { loadCircleList, type ListedCircle } from './audubonCircleList.ts';
import { audubonCirclePageUrl, fetchAudubonCircleDetails } from './audubonCirclePage.ts';
import type { DataCredit } from './dataCredits.ts';
import { AudubonRequestError, AudubonUnreachableError } from './errors.ts';
import { distanceMiles, type LngLat } from './nearby.ts';

export const MIN_CIRCLE_SEARCH_LENGTH = 2;

/**
 * The credit Audubon's CBC Data Terms of Use require, word for word, on anything that shows circle data. Birds Canada
 * is linked as well, since the circle list holds Canadian circles.
 */
export const CBC_DATA_CREDIT: DataCredit = {
  source: 'christmas-bird-count',
  parts: [
    'CBC data assets are provided by the ',
    { text: 'National Audubon Society', url: 'https://www.audubon.org' },
    ' and through the generous efforts of ',
    { text: 'Birds Canada', url: 'https://www.birdscanada.org' },
    ' and countless volunteers across the Western Hemisphere. More about the ',
    { text: 'Christmas Bird Count', url: 'https://www.christmasbirdcount.org' },
    '.',
  ],
};

/** Most circles a search lists. */
const MAX_CIRCLE_RESULTS = 20;

export interface AudubonCircleResult {
  code: string;
  name: string;
  state: string;
  lat: number;
  lng: number;
  source: 'audubon';
  joinUrl: string;
  countDate?: string;
}

function toResult(circle: ListedCircle): AudubonCircleResult {
  return {
    code: circle.code,
    name: circle.name,
    state: circle.state,
    lat: circle.lat,
    lng: circle.lng,
    source: 'audubon',
    joinUrl: audubonCirclePageUrl(circle.code),
    countDate: circle.countDate ?? undefined,
  };
}

function exactCodeFirstThenName(term: string) {
  return (a: ListedCircle, b: ListedCircle): number => {
    if (a.code === term && b.code !== term) return -1;
    if (b.code === term && a.code !== term) return 1;
    return a.name.localeCompare(b.name);
  };
}

/**
 * Searches Audubon's circles by code or name, exact code first, then by name.
 * @returns no circles when the search text is too short
 * @throws AudubonCircleListError when the circle list cannot be loaded
 */
export async function searchAudubonCircles(query: string): Promise<AudubonCircleResult[]> {
  const term = query.trim().toUpperCase();
  if (term.length < MIN_CIRCLE_SEARCH_LENGTH) return [];
  const circles = await loadCircleList();
  return circles
    .filter((circle) => circle.code.includes(term) || circle.name.toUpperCase().includes(term))
    .sort(exactCodeFirstThenName(term))
    .slice(0, MAX_CIRCLE_RESULTS)
    .map(toResult);
}

/**
 * Finds Audubon's circles within the distance of a point, nearest center first.
 * @returns at most 20 circles
 * @throws AudubonCircleListError when the circle list cannot be loaded
 */
export async function findAudubonCirclesNear(at: LngLat, radiusMiles: number): Promise<AudubonCircleResult[]> {
  const circles = await loadCircleList();
  return circles
    .map((circle) => ({ circle, miles: distanceMiles(at, [circle.lng, circle.lat]) }))
    .filter(({ miles }) => miles <= radiusMiles)
    .sort((a, b) => a.miles - b.miles)
    .slice(0, MAX_CIRCLE_RESULTS)
    .map(({ circle }) => toResult(circle));
}

/**
 * Fills count date and center from the circle's details.
 * Returns the result unchanged when the details cannot be read or lack the circle.
 */
export async function withAudubonPageDetails(result: AudubonCircleResult): Promise<AudubonCircleResult> {
  let details;
  try {
    details = await fetchAudubonCircleDetails(result.code);
  } catch (err) {
    // The listed circle is still usable when its details cannot be read.
    if (err instanceof AudubonRequestError || err instanceof AudubonUnreachableError) return result;
    throw err;
  }
  if (!details) return result;
  return {
    ...result,
    name: details.name,
    state: details.stateProvince ?? result.state,
    lat: details.lat,
    lng: details.lng,
    joinUrl: details.pageUrl,
    countDate: details.countDate ?? result.countDate,
  };
}

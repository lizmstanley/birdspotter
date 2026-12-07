import type { LiveLocation } from './locationTracking.ts';
import type { LngLat } from './nearby.ts';
import type { NearbyData } from './useNearbyData.ts';

type LoadState = Pick<
  NearbyData,
  'isLoading' | 'error' | 'keyProblem' | 'hasNoSignal' | 'sightingsFetchedAt' | 'hotspotsFetchedAt'
>;

function hasFailed(data: LoadState): boolean {
  return data.error !== null || data.keyProblem !== null || data.hasNoSignal;
}

function isAnyListHeld(data: LoadState): boolean {
  return data.sightingsFetchedAt !== null || data.hotspotsFetchedAt !== null;
}

/**
 * @param origin the point the rows are measured from, or null when none is known yet
 * @returns that eBird data is loading, what location would add, or null once the rows are loaded and measured
 */
export function nearbyProgressText(origin: LngLat | null, live: LiveLocation, data: LoadState): string | null {
  if (data.isLoading) return 'Loading eBird data…';
  if (origin) return null;
  if (live.error) return live.error.text;
  if (live.isTracking) return 'Finding your location…';
  if (isAnyListHeld(data)) return 'Turn on location with the location button on the map to see how far away each place is.';
  // A failed search around a fixed place is not fixed by location; the failure shows instead.
  if (hasFailed(data)) return null;
  return 'Turn on location with the location button on the map to see what is nearby.';
}

/** @returns false while there is nothing to list: no origin to search around, and no list loading or held */
export function isListShown(origin: LngLat | null, data: LoadState): boolean {
  return origin !== null || data.isLoading || isAnyListHeld(data);
}

/** A retry after a failure keeps the failure until it settles, so this tells a retry from a first load. */
function isFirstLoad(data: LoadState): boolean {
  return data.isLoading && !hasFailed(data);
}

/** @returns true while the first sightings load runs, so the Sightings list holds no rows yet */
export function isSightingsSkeletonShown(data: LoadState): boolean {
  return isFirstLoad(data) && data.sightingsFetchedAt === null;
}

/** @returns true while the first load of the hotspots or the sightings runs, since the ranking needs both */
export function isHotspotsSkeletonShown(data: LoadState): boolean {
  return isFirstLoad(data) && (data.hotspotsFetchedAt === null || data.sightingsFetchedAt === null);
}

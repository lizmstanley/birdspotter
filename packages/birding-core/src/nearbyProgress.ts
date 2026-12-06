import type { LiveLocation } from './locationTracking.ts';
import type { LngLat } from './nearby.ts';
import type { NearbyData } from './useNearbyData.ts';

type LoadState = Pick<
  NearbyData,
  'isLoading' | 'error' | 'keyProblem' | 'hasNoSignal' | 'sightingsFetchedAt' | 'hotspotsFetchedAt'
>;

function waitingText(live: LiveLocation): string {
  if (live.error) return live.error.text;
  if (live.isTracking) return 'Finding your location…';
  return 'Turn on location with the location button on the map to see what is nearby.';
}

/**
 * @param origin the point the rows are measured from, or null when none is known yet
 * @returns why no rows show yet, that eBird data is loading, or null once the rows are loaded
 */
export function nearbyProgressText(origin: LngLat | null, live: LiveLocation, isLoading: boolean): string | null {
  if (!origin) return waitingText(live);
  return isLoading ? 'Loading eBird data…' : null;
}

/** A retry after a failure keeps the failure until it settles, so this tells a retry from a first load. */
function isFirstLoad(origin: LngLat | null, data: LoadState): boolean {
  const hasFailed = data.error !== null || data.keyProblem !== null || data.hasNoSignal;
  return origin !== null && data.isLoading && !hasFailed;
}

/** @returns true while the first sightings load runs, so the Sightings list holds no rows yet */
export function isSightingsSkeletonShown(origin: LngLat | null, data: LoadState): boolean {
  return isFirstLoad(origin, data) && data.sightingsFetchedAt === null;
}

/** @returns true while the first load of the hotspots or the sightings runs, since the ranking needs both */
export function isHotspotsSkeletonShown(origin: LngLat | null, data: LoadState): boolean {
  return isFirstLoad(origin, data) && (data.hotspotsFetchedAt === null || data.sightingsFetchedAt === null);
}

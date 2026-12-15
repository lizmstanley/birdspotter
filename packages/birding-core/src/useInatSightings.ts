import { useCallback, useEffect, useMemo, useState } from 'react';
import { describeError } from './describeError.ts';
import { InatBusyError, InatUnreachableError } from './errors.ts';
import { fetchInatSightings, type InatSighting } from './inaturalist.ts';
import { latestOfEachSpecies } from './inatSpecies.ts';
import { nearbyQuery, type LngLat, type NearbyQuery, type RegionTest } from './nearby.ts';
import { heldAfterFailure, holdDateWhen, sightingsDelayMs, type FetchOutcome } from './nearbyRefresh.ts';
import { isSameQuery, useFetchAgainWhileShown } from './useNearbyData.ts';

export const INAT_BUSY_TEXT = 'iNaturalist asked apps to slow down. Its sightings come back in a minute or so.';

export interface InatData {
  /** One per species, its latest inside the search, in the order iNaturalist sent them. */
  readonly sightings: readonly InatSighting[];
  /** iNaturalist matched more observations than one request returns, so older ones are left out. */
  readonly isCut: boolean;
  readonly error: string | null;
  /** iNaturalist could not be reached at the last fetch. */
  readonly hasNoSignal: boolean;
  readonly isLoading: boolean;
  /** When iNaturalist sent the sightings held, in epoch milliseconds, or null when none are held. */
  readonly fetchedAt: number | null;
  /** Asks iNaturalist at once, past any saved copy; null while there is no search. */
  readonly refresh: (() => void) | null;
}

interface InatRequest {
  readonly query: NearbyQuery;
  readonly backDays: number;
  /** Changes each time the list is due again, so the same search is fetched again. */
  readonly fetchCount: number;
}

interface InatFetch {
  readonly count: number;
  /** The person asked for the latest sightings, so this fetch skips the saved copy. */
  readonly skipsSavedCopy: boolean;
}

interface Held {
  readonly sightings: readonly InatSighting[];
  readonly isCut: boolean;
}

interface Loaded extends FetchOutcome {
  readonly request: InatRequest;
  readonly data: Held;
  readonly fetchedAt: number | null;
}

const NO_OUTCOME: FetchOutcome = { error: null, keyProblem: null, hasNoSignal: false };
const NOTHING_HELD: Held = { sightings: [], isCut: false };
const FIRST_FETCH: InatFetch = { count: 0, skipsSavedCopy: false };

function isSameSearch(a: InatRequest, b: InatRequest): boolean {
  return isSameQuery(a.query, b.query) && a.backDays === b.backDays;
}

function errorText(err: unknown): string {
  return err instanceof InatBusyError ? INAT_BUSY_TEXT : describeError(err);
}

function nextFetch(skipsSavedCopy: boolean): (last: InatFetch) => InatFetch {
  return (last) => ({ count: last.count + 1, skipsSavedCopy });
}

/**
 * iNaturalist's recent research-grade bird sightings over the search the eBird lists use, on the same timing: fetched
 * again at each interval while the page is shown, a minute after a failure, and held with no signal as eBird's are.
 * Needs no eBird key.
 * @param isOn false to ask iNaturalist nothing and return null
 * @param pinnedQuery the search the app holds in place, or null to search around the person
 * @param searchRadiusMiles how far around the person to search when nothing is pinned
 * @param refreshMs the refresh interval and the saved-copy age limit
 * @param isInside which sightings count, as an area does; null for all
 * @param holdDate a local date, as YYYY-MM-DD, on which data fetched that day stays with no signal until the day ends;
 *   null for none
 */
export function useInatSightings(
  isOn: boolean,
  pinnedQuery: NearbyQuery | null,
  position: LngLat | null,
  searchRadiusMiles: number,
  backDays: number,
  refreshMs: number,
  isInside: RegionTest | null,
  holdDate: string | null
): InatData | null {
  const [query, setQuery] = useState<NearbyQuery | null>(null);
  const [inatFetch, setInatFetch] = useState(FIRST_FETCH);
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  const nextQuery = isOn ? nearbyQuery(pinnedQuery, position, query, searchRadiusMiles) : null;
  // Kept in state so it moves only when nearbyQuery moves it, not on every location fix.
  if (nextQuery !== query && !isSameQuery(nextQuery, query)) setQuery(nextQuery);

  const [lng, lat] = query?.center ?? [0, 0];
  const radiusMiles = query?.radiusMiles ?? 0;
  const hasQuery = query !== null;
  const { count: fetchCount, skipsSavedCopy } = inatFetch;
  const maxAgeMs = skipsSavedCopy ? 0 : refreshMs;

  useEffect(() => {
    if (!hasQuery) return;
    const request: InatRequest = { query: { center: [lng, lat], radiusMiles }, backDays, fetchCount };
    let isCurrent = true;
    fetchInatSightings(lat, lng, radiusMiles, backDays, maxAgeMs, holdDate)
      .then((list) => {
        if (!isCurrent) return;
        setLoaded({
          request,
          data: { sightings: list.sightings, isCut: list.isCut },
          fetchedAt: list.fetchedAt,
          hasNoSignal: list.isNoSignalCopy,
          error: null,
          keyProblem: null,
        });
      })
      .catch((err: unknown) => {
        if (!isCurrent) return;
        const failedAt = Date.now();
        const hasNoSignal = err instanceof InatUnreachableError;
        const heldDate = holdDateWhen(hasNoSignal, holdDate);
        // Sightings from another search are never held for this one.
        const heldFor = (last: Loaded | null): Loaded | null => (last && isSameSearch(last.request, request) ? last : null);
        setLoaded((last) => ({
          request,
          ...(heldAfterFailure(heldFor(last), failedAt, false, heldDate) ?? { data: NOTHING_HELD, fetchedAt: null }),
          error: errorText(err),
          keyProblem: null,
          hasNoSignal,
        }));
      });
    return () => {
      isCurrent = false;
    };
  }, [hasQuery, lng, lat, radiusMiles, backDays, fetchCount, maxAgeMs, holdDate]);

  const fetchAgain = useCallback(() => setInatFetch(nextFetch(false)), []);
  const refresh = useCallback(() => setInatFetch(nextFetch(true)), []);
  const settled = loaded?.request.fetchCount === fetchCount ? loaded : null;
  // No timer while a newer fetch is out, so a timed fetch never cancels a refresh the person asked for.
  useFetchAgainWhileShown(settled, sightingsDelayMs(loaded ?? NO_OUTCOME, refreshMs), holdDate, fetchAgain);

  const held = hasQuery ? loaded : null;
  const heldSightings = held?.data.sightings;
  const sightings = useMemo(() => {
    const all = heldSightings ?? NOTHING_HELD.sightings;
    return latestOfEachSpecies(isInside ? all.filter(isInside) : all);
  }, [heldSightings, isInside]);
  if (!isOn) return null;
  const isLoaded =
    loaded !== null &&
    query !== null &&
    isSameSearch(loaded.request, { query, backDays, fetchCount }) &&
    loaded.request.fetchCount === fetchCount;
  return {
    sightings,
    isCut: held?.data.isCut ?? false,
    error: held && !held.hasNoSignal ? held.error : null,
    hasNoSignal: held?.hasNoSignal ?? false,
    isLoading: hasQuery && !isLoaded,
    fetchedAt: held?.fetchedAt ?? null,
    refresh: hasQuery ? refresh : null,
  };
}


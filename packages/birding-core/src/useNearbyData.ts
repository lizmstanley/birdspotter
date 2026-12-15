import { useCallback, useEffect, useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import { describeError } from './describeError.ts';
import { EbirdKeyRejectedError, EbirdKeyUnsendableError, EbirdUnreachableError } from './errors.ts';
import {
  EBIRD_DATA_LIFETIME_MS,
  fetchHotspotsInCircle,
  fetchRecentNotableSightingsInCircle,
  fetchRecentSightingsAtPlace,
  fetchRecentSightingsInCircle,
  fetchRecentSpeciesSightingsInCircle,
  type EbirdHotspot,
  type EbirdList,
  type EbirdObservation,
} from './ebird.ts';
import { nearbyQuery, recentlyVisitedInside, withNewestInside, type CloserLook, type LngLat, type NearbyQuery } from './nearby.ts';
import {
  fetchAgainAt,
  heldAfterFailure,
  holdDateWhen,
  hotspotsDelayMs,
  sightingsDelayMs,
  type FetchOutcome,
  type KeyProblem,
} from './nearbyRefresh.ts';

interface ListRequest {
  readonly query: NearbyQuery;
  /** Changes each time the list is due again, so the same query is fetched again. */
  readonly fetchCount: number;
}

interface SightingsRequest extends ListRequest {
  readonly backDays: number;
  readonly closerLook: CloserLook | null;
}

/** One fetch of the sightings. */
interface SightingsFetch {
  readonly count: number;
  /** The person asked for the latest sightings, so this fetch skips every saved copy. */
  readonly skipsSavedCopy: boolean;
}

interface Sightings {
  readonly regular: readonly EbirdObservation[];
  readonly notable: readonly EbirdObservation[];
}

/** Fetches the latest report of one species at each place, over the same search as the sightings. */
export type SpeciesPlacesFetcher = (speciesCode: string) => Promise<EbirdList<EbirdObservation>>;

export interface NearbyData extends Sightings {
  readonly hotspots: readonly EbirdHotspot[];
  readonly error: string | null;
  readonly keyProblem: KeyProblem | null;
  readonly isLoading: boolean;
  /** eBird could not be reached at the last fetch of either list. */
  readonly hasNoSignal: boolean;
  /** When eBird sent the sightings shown, in epoch milliseconds, or null when none are held. */
  readonly sightingsFetchedAt: number | null;
  /** When eBird sent the hotspots shown, in epoch milliseconds, or null when none are held. */
  readonly hotspotsFetchedAt: number | null;
  /** Null while there is no search. A new function each time the sightings are due again. */
  readonly fetchSpeciesPlaces: SpeciesPlacesFetcher | null;
  /** Asks eBird for the sightings at once, past any saved copy; null while there is no search. */
  readonly refreshSightings: (() => void) | null;
}

interface Fetched<Data> {
  readonly data: Data;
  readonly fetchedAt: number;
  readonly hasNoSignal: boolean;
}

interface Loaded<Request, Data> extends FetchOutcome {
  readonly request: Request;
  readonly data: Data;
  readonly fetchedAt: number | null;
}

const NO_OUTCOME: FetchOutcome = { error: null, keyProblem: null, hasNoSignal: false };
const NO_SIGHTINGS: Sightings = { regular: [], notable: [] };
const NO_HOTSPOTS: readonly EbirdHotspot[] = [];
const FIRST_SIGHTINGS_FETCH: SightingsFetch = { count: 0, skipsSavedCopy: false };

/**
 * Fetches the eBird data for the Nearby and Suggestions lists, nothing while the key is empty. Regular and notable sightings are fetched together, and again at each
 * interval while the page is shown; hotspots change rarely, so they use a copy saved in the last 6 hours and are
 * fetched again only for a new query or key, after a failure, or when 6 hours old. With no signal, each list shows a
 * saved copy or the last data it held, until that data is 6 hours old, or on the hold date, until the day ends for data
 * fetched that day.
 * @param pinnedQuery the search the app holds in place, or null to search around the person
 * @param searchRadiusMiles how far around the person to search when nothing is pinned
 * @param refreshMs both the sightings refresh interval and their saved-copy age limit. A copy just short of this age
 *   when the list loads is replaced at the next refresh, so the sightings shown are never twice this old. A refresh
 *   the person asks for skips the saved copies.
 * @param closerLook a smaller search whose reports, and those of each hotspot inside it, replace the regular sightings
 *   species by species; null for none
 * @param holdDate a local date, as YYYY-MM-DD, on which data fetched that day stays with no signal until the day ends;
 *   null for none
 */
export function useNearbyData(
  apiKey: string,
  pinnedQuery: NearbyQuery | null,
  position: LngLat | null,
  searchRadiusMiles: number,
  backDays: number,
  refreshMs: number,
  closerLook: CloserLook | null,
  holdDate: string | null
): NearbyData {
  const [query, setQuery] = useState<NearbyQuery | null>(null);
  const [sightingsFetch, setSightingsFetch] = useState(FIRST_SIGHTINGS_FETCH);
  const [hotspotsFetchCount, setHotspotsFetchCount] = useState(0);
  const [sightings, setSightings] = useState<Loaded<SightingsRequest, Sightings> | null>(null);
  const [hotspots, setHotspots] = useState<Loaded<ListRequest, readonly EbirdHotspot[]> | null>(null);

  const nextQuery = apiKey ? nearbyQuery(pinnedQuery, position, query, searchRadiusMiles) : null;
  // Kept in state so it moves only when nearbyQuery moves it, not on every location fix.
  if (nextQuery !== query && !isSameQuery(nextQuery, query)) setQuery(nextQuery);

  const [lng, lat] = query?.center ?? [0, 0];
  const radiusMiles = query?.radiusMiles ?? 0;
  const hasQuery = query !== null;
  const queryHotspots = hotspots && isSameQuery(hotspots.request.query, query) ? hotspots.data : NO_HOTSPOTS;
  // A string, so the sightings are fetched again only when the set of hotspots asked about changes.
  const insideHotspotIds = useMemo(
    () => (closerLook ? recentlyVisitedInside(queryHotspots, closerLook.isInside, backDays, new Date()).join(',') : ''),
    [queryHotspots, closerLook, backDays]
  );

  useEffect(() => {
    if (!hasQuery) return;
    const request = { query: { center: [lng, lat] as const, radiusMiles }, fetchCount: hotspotsFetchCount };
    const fetched = fetchHotspotsInCircle(apiKey, lat, lng, radiusMiles, EBIRD_DATA_LIFETIME_MS, holdDate).then(
      fromList
    );
    return loadInto(setHotspots, request, fetched, NO_HOTSPOTS, holdDate);
  }, [apiKey, hasQuery, lng, lat, radiusMiles, hotspotsFetchCount, holdDate]);

  const { count: sightingsFetchCount, skipsSavedCopy } = sightingsFetch;
  const sightingsMaxAgeMs = skipsSavedCopy ? 0 : refreshMs;
  useEffect(() => {
    if (!hasQuery) return;
    const searched = { center: [lng, lat] as const, radiusMiles };
    const request = { query: searched, backDays, closerLook, fetchCount: sightingsFetchCount };
    const placeIds = insideHotspotIds === '' ? [] : insideHotspotIds.split(',');
    const fetched = fetchSightings(apiKey, searched, backDays, closerLook, placeIds, sightingsMaxAgeMs, holdDate);
    return loadInto(setSightings, request, fetched, NO_SIGHTINGS, holdDate);
  }, [
    apiKey,
    hasQuery,
    lng,
    lat,
    radiusMiles,
    backDays,
    sightingsFetchCount,
    sightingsMaxAgeMs,
    closerLook,
    insideHotspotIds,
    holdDate,
  ]);

  const fetchSpeciesPlaces = useCallback(
    (speciesCode: string) =>
      fetchRecentSpeciesSightingsInCircle(apiKey, speciesCode, lat, lng, radiusMiles, backDays, refreshMs, holdDate),
    // sightingsFetchCount is not read, but a new count must give a new function, so open places refresh with the list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [apiKey, lat, lng, radiusMiles, backDays, refreshMs, holdDate, sightingsFetchCount]
  );
  const fetchSightingsAgain = useCallback(() => setSightingsFetch(nextSightingsFetch(false)), []);
  const refreshSightings = useCallback(() => setSightingsFetch(nextSightingsFetch(true)), []);
  const fetchHotspotsAgain = useCallback(() => setHotspotsFetchCount((count) => count + 1), []);

  const sightingsOutcome = sightings ?? NO_OUTCOME;
  const hotspotsOutcome = hotspots ?? NO_OUTCOME;
  const sightingsDelay = sightingsDelayMs(sightingsOutcome, refreshMs);
  const hotspotsDelay = hotspotsDelayMs(hotspotsOutcome, refreshMs);
  // No timer while a newer fetch is out, so a timed fetch never cancels a refresh the person asked for.
  useFetchAgainWhileShown(settledOnly(sightings, sightingsFetchCount), sightingsDelay, holdDate, fetchSightingsAgain);
  useFetchAgainWhileShown(settledOnly(hotspots, hotspotsFetchCount), hotspotsDelay, holdDate, fetchHotspotsAgain);

  const isSightingsLoaded =
    isLoadedFor(sightings?.request ?? null, query, sightingsFetchCount) &&
    sightings?.request.backDays === backDays &&
    sightings.request.closerLook === closerLook;
  const isHotspotsLoaded = isLoadedFor(hotspots?.request ?? null, query, hotspotsFetchCount);
  // The lists show without a position, so a search that ended, such as a removed circle, must not leave its lists or errors.
  const heldSightings = hasQuery ? sightings : null;
  const heldHotspots = hasQuery ? hotspots : null;
  const heldSightingsOutcome = heldSightings ?? NO_OUTCOME;
  const heldHotspotsOutcome = heldHotspots ?? NO_OUTCOME;
  return {
    hotspots: heldHotspots?.data ?? NO_HOTSPOTS,
    ...(heldSightings?.data ?? NO_SIGHTINGS),
    error: shownError(heldSightingsOutcome) ?? shownError(heldHotspotsOutcome),
    keyProblem: heldSightingsOutcome.keyProblem ?? heldHotspotsOutcome.keyProblem,
    isLoading: query !== null && !(isSightingsLoaded && isHotspotsLoaded),
    hasNoSignal: heldSightingsOutcome.hasNoSignal || heldHotspotsOutcome.hasNoSignal,
    sightingsFetchedAt: heldSightings?.fetchedAt ?? null,
    hotspotsFetchedAt: heldHotspots?.fetchedAt ?? null,
    fetchSpeciesPlaces: hasQuery ? fetchSpeciesPlaces : null,
    refreshSightings: hasQuery ? refreshSightings : null,
  };
}

/** The data loaded for the latest fetch count, or null while that fetch is still out. */
function settledOnly<Loaded extends { readonly request: ListRequest }>(
  loaded: Loaded | null,
  fetchCount: number
): Loaded | null {
  return loaded?.request.fetchCount === fetchCount ? loaded : null;
}

function nextSightingsFetch(skipsSavedCopy: boolean): (last: SightingsFetch) => SightingsFetch {
  return (last) => ({ count: last.count + 1, skipsSavedCopy });
}

/**
 * Regular and notable sightings together, with the closer look's reports in place of the regular ones species by
 * species.
 * @param maxAgeMs the saved-copy age limit for every list; 0 to ask eBird for each
 * @param holdDate see `useNearbyData`
 */
export async function fetchSightings(
  apiKey: string,
  query: NearbyQuery,
  backDays: number,
  closerLook: CloserLook | null,
  placeIds: readonly string[],
  maxAgeMs: number,
  holdDate: string | null
): Promise<Fetched<Sightings>> {
  const [lng, lat] = query.center;
  const [regular, notable, closeLists] = await Promise.all([
    fetchRecentSightingsInCircle(apiKey, lat, lng, query.radiusMiles, backDays, maxAgeMs, holdDate),
    fetchRecentNotableSightingsInCircle(apiKey, lat, lng, query.radiusMiles, backDays, maxAgeMs, holdDate),
    fetchCloserLook(apiKey, closerLook, placeIds, backDays, maxAgeMs, holdDate),
  ]);
  const lists = [regular, notable, ...closeLists];
  const close = closeLists.flatMap((list) => list.items);
  return {
    data: {
      regular: closerLook ? withNewestInside(regular.items, close, closerLook.isInside) : regular.items,
      notable: notable.items,
    },
    fetchedAt: Math.min(...lists.map((list) => list.fetchedAt)),
    hasNoSignal: lists.some((list) => list.isNoSignalCopy),
  };
}

/**
 * The closer look only adds to the regular sightings, so a list that fails is left out rather than failing them all.
 * @returns the closer look's own search and each place, those that loaded; nothing when there is no closer look
 * @throws EbirdKeyRejectedError or EbirdKeyUnsendableError, so the key problem shows as it does for the other lists
 */
export async function fetchCloserLook(
  apiKey: string,
  closerLook: CloserLook | null,
  placeIds: readonly string[],
  backDays: number,
  refreshMs: number,
  holdDate: string | null
): Promise<EbirdList<EbirdObservation>[]> {
  if (!closerLook) return [];
  const [lng, lat] = closerLook.query.center;
  const settled = await Promise.allSettled([
    fetchRecentSightingsInCircle(apiKey, lat, lng, closerLook.query.radiusMiles, backDays, refreshMs, holdDate),
    ...placeIds.map((locId) => fetchRecentSightingsAtPlace(apiKey, locId, backDays, refreshMs, holdDate)),
  ]);
  const loaded: EbirdList<EbirdObservation>[] = [];
  for (const result of settled) {
    if (result.status === 'fulfilled') loaded.push(result.value);
    else if (keyProblemOf(result.reason) !== null) throw result.reason;
  }
  return loaded;
}

function fromList<T>(list: EbirdList<T>): Fetched<readonly T[]> {
  return { data: list.items, fetchedAt: list.fetchedAt, hasNoSignal: list.isNoSignalCopy };
}

function keyProblemOf(err: unknown): KeyProblem | null {
  if (err instanceof EbirdKeyRejectedError) return 'rejected';
  if (err instanceof EbirdKeyUnsendableError) return 'unsendable';
  return null;
}

/** No signal has its own notice, so its error text is not shown. */
function shownError(outcome: FetchOutcome): string | null {
  return outcome.hasNoSignal ? null : outcome.error;
}

/**
 * Stores what a fetch settles to, unless the effect that started it is cleaned up first.
 * @param holdDate see `useNearbyData`
 * @returns the effect cleanup
 */
function loadInto<Request, Data>(
  setLoaded: Dispatch<SetStateAction<Loaded<Request, Data> | null>>,
  request: Request,
  fetched: Promise<Fetched<Data>>,
  empty: Data,
  holdDate: string | null
): () => void {
  let isCurrent = true;
  fetched
    .then(({ data, fetchedAt, hasNoSignal }) => {
      if (isCurrent) setLoaded({ request, data, fetchedAt, hasNoSignal, error: null, keyProblem: null });
    })
    .catch((err: unknown) => {
      if (!isCurrent) return;
      const failedAt = Date.now();
      const keyProblem = keyProblemOf(err);
      const hasNoSignal = err instanceof EbirdUnreachableError;
      const heldDate = holdDateWhen(hasNoSignal, holdDate);
      setLoaded((last) => ({
        request,
        ...(heldAfterFailure(last, failedAt, keyProblem !== null, heldDate) ?? { data: empty, fetchedAt: null }),
        error: describeError(err),
        keyProblem,
        hasNoSignal,
      }));
    });
  return () => {
    isCurrent = false;
  };
}

/**
 * Fetches again a while after each load, or once the data loaded reaches its lifetime, or when the page is next
 * shown if it was hidden then. A phone can pause timers while the page is hidden, so the visibility check covers a
 * timer that never fired.
 * @param delayMs how long after the load to fetch again; null to wait for a new load or the lifetime end
 * @param holdDate see `useNearbyData`
 * @param fetchAgain the same function on every render, so each render does not restart the timer
 */
export function useFetchAgainWhileShown(
  loaded: { readonly request: object; readonly fetchedAt: number | null; readonly hasNoSignal: boolean } | null,
  delayMs: number | null,
  holdDate: string | null,
  fetchAgain: () => void
): void {
  const loadedRequest = loaded?.request ?? null;
  const fetchedAt = loaded?.fetchedAt ?? null;
  const heldDate = holdDateWhen(loaded?.hasNoSignal ?? false, holdDate);
  useEffect(() => {
    if (!loadedRequest) return;
    const dueAt = fetchAgainAt(Date.now(), delayMs, fetchedAt, heldDate);
    if (dueAt === null) return;
    const fetchAgainIfDue = (): void => {
      if (document.visibilityState === 'visible' && Date.now() >= dueAt) fetchAgain();
    };
    const timer = setTimeout(fetchAgainIfDue, Math.max(0, dueAt - Date.now()));
    document.addEventListener('visibilitychange', fetchAgainIfDue);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', fetchAgainIfDue);
    };
  }, [loadedRequest, fetchedAt, delayMs, heldDate, fetchAgain]);
}

export function isSameQuery(a: NearbyQuery | null, b: NearbyQuery | null): boolean {
  if (a === null || b === null) return a === b;
  return a.center[0] === b.center[0] && a.center[1] === b.center[1] && a.radiusMiles === b.radiusMiles;
}

function isLoadedFor(loaded: ListRequest | null, query: NearbyQuery | null, fetchCount: number): boolean {
  return loaded !== null && isSameQuery(loaded.query, query) && loaded.fetchCount === fetchCount;
}

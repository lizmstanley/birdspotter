import { useRef, useState } from 'react';
import { describeError } from '../../services/describeError.ts';
import {
  EBIRD_DATA_LIFETIME_MS,
  fetchHotspotsInCircle,
  fetchRecentNotableSightingsInCircle,
  fetchRecentSightingsInCircle,
  type EbirdHotspot,
  type EbirdObservation,
} from '@birdspotter/birding-core/ebird.ts';
import { InatBusyError } from '@birdspotter/birding-core/errors.ts';
import { INAT_PAGE_SIZE, fetchInatSightings, type InatList, type InatSighting } from '@birdspotter/birding-core/inaturalist.ts';
import { latestOfEachSpecies } from '@birdspotter/birding-core/inatSpecies.ts';
import { groupNotableSightings } from './notableSightings.ts';

type InatResult = { readonly list: InatList; readonly error: null } | { readonly list: null; readonly error: unknown };

/** @returns the status line's iNaturalist sentence: what loaded, or why nothing did */
export function inatStatusText(result: InatResult, speciesCount: number): string {
  if (result.list) {
    const cut = result.list.isCut ? `, from the latest ${INAT_PAGE_SIZE} observations` : '';
    return `iNaturalist: ${speciesCount} species${cut}.`;
  }
  const why =
    result.error instanceof InatBusyError
      ? `iNaturalist asked apps to slow down. Load again after ${new Date(result.error.retryAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}.`
      : describeError(result.error);
  return `iNaturalist sightings did not load: ${why}`;
}

/** The place to load sightings for: a circle's center and radius, with the code the status line names. */
export interface SightingsPlace {
  readonly circleCode: string;
  readonly lat: number;
  readonly lng: number;
  readonly radiusMiles: number;
}

/** The requests one load makes, passed in so tests can stand in for eBird and iNaturalist. */
export interface SightingsFetchers {
  readonly hotspots: typeof fetchHotspotsInCircle;
  readonly recent: typeof fetchRecentSightingsInCircle;
  readonly notable: typeof fetchRecentNotableSightingsInCircle;
  readonly inat: typeof fetchInatSightings;
}

const LIVE_FETCHERS: SightingsFetchers = {
  hotspots: fetchHotspotsInCircle,
  recent: fetchRecentSightingsInCircle,
  notable: fetchRecentNotableSightingsInCircle,
  inat: fetchInatSightings,
};

export interface LoadedEbird {
  readonly hotspots: readonly EbirdHotspot[];
  readonly sightings: readonly EbirdObservation[];
  readonly notableSightings: readonly EbirdObservation[];
  /** When the oldest list came from eBird, in epoch milliseconds */
  readonly fetchedAt: number;
}

/** What one load found, and the status line that says so. */
export interface LoadedSightings {
  /** Null with no eBird key: eBird was not asked. */
  readonly ebird: LoadedEbird | null;
  readonly inatSightings: readonly InatSighting[];
  readonly inatFetchedAt: number | null;
  readonly status: string;
}

export const NO_KEY_TEXT =
  'An eBird key adds hotspots and eBird sightings: add your free key on the Help & API Keys tab.';

function asInatResult(request: Promise<InatList>): Promise<InatResult> {
  // iNaturalist is a separate source: its failure alone still shows eBird's data.
  return request.then(
    (list): InatResult => ({ list, error: null }),
    (error: unknown): InatResult => ({ list: null, error })
  );
}

/**
 * Loads iNaturalist sightings inside the circle, and eBird's hotspots and sightings too when there is a key.
 * @throws the hotspots or recent sightings request's error, with a key
 */
export async function loadSightings(
  ebirdApiKey: string,
  place: SightingsPlace,
  backDays: number,
  fetchers: SightingsFetchers = LIVE_FETCHERS
): Promise<LoadedSightings> {
  const { circleCode, lat, lng, radiusMiles } = place;
  const inatRequest = asInatResult(fetchers.inat(lat, lng, radiusMiles, backDays, EBIRD_DATA_LIFETIME_MS, null));
  if (!ebirdApiKey) {
    const inat = await inatRequest;
    const inatSightings = inat.list ? latestOfEachSpecies(inat.list.sightings) : [];
    const shown = inat.list ? ' Hover any icon for details or click to open it. Data from iNaturalist.' : '';
    return {
      ebird: null,
      inatSightings,
      inatFetchedAt: inat.list?.fetchedAt ?? null,
      status: `${inatStatusText(inat, inatSightings.length)} ${NO_KEY_TEXT}${shown}`,
    };
  }
  const [hotspotList, sightingList, notable, inat] = await Promise.all([
    fetchers.hotspots(ebirdApiKey, lat, lng, radiusMiles),
    fetchers.recent(ebirdApiKey, lat, lng, radiusMiles, backDays),
    // A notable failure alone still shows the hotspots and recent sightings.
    fetchers.notable(ebirdApiKey, lat, lng, radiusMiles, backDays).then(
      ({ items, fetchedAt }) => ({ items, fetchedAt, error: null }),
      (error: unknown) => ({ items: [], fetchedAt: null, error })
    ),
    inatRequest,
  ]);
  const hs = hotspotList.items;
  const groups = groupNotableSightings(sightingList.items, notable.items);
  const inatSightings = inat.list ? latestOfEachSpecies(inat.list.sightings) : [];
  const found =
    notable.error === null
      ? `Found ${hs.length} hotspots, ${groups.notable.length} notable species, and ${groups.recent.length} other recent species inside ${circleCode}.`
      : `Found ${hs.length} hotspots and ${groups.recent.length} recent species inside ${circleCode}. Notable sightings did not load: ${describeError(notable.error)}`;
  return {
    ebird: {
      hotspots: hs,
      sightings: groups.recent,
      notableSightings: groups.notable,
      fetchedAt: Math.min(hotspotList.fetchedAt, sightingList.fetchedAt, notable.fetchedAt ?? Infinity),
    },
    inatSightings,
    inatFetchedAt: inat.list?.fetchedAt ?? null,
    status: `${found} ${inatStatusText(inat, inatSightings.length)} Hover any icon for details or click to open it. Data from eBird.org and iNaturalist. Saved hotspots are kept for the day, sightings for 6 hours.`,
  };
}

interface EbirdDataOptions {
  readonly ebirdApiKey: string;
  readonly setStatus: (message: string | null) => void;
}

export function useEbirdData({ ebirdApiKey, setStatus }: EbirdDataOptions) {
  const [backDays, setBackDays] = useState(7);
  const [hotspots, setHotspots] = useState<readonly EbirdHotspot[]>([]);
  const [sightings, setSightings] = useState<readonly EbirdObservation[]>([]);
  const [notableSightings, setNotableSightings] = useState<readonly EbirdObservation[]>([]);
  const [inatSightings, setInatSightings] = useState<readonly InatSighting[]>([]);
  /** When iNaturalist sent the loaded sightings, in epoch milliseconds; null with none loaded */
  const [inatFetchedAt, setInatFetchedAt] = useState<number | null>(null);
  /** When the oldest loaded list came from eBird, in epoch milliseconds; null with nothing loaded */
  const [fetchedAt, setFetchedAt] = useState<number | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const latestRequestRef = useRef(0);

  function clear() {
    latestRequestRef.current += 1;
    setHotspots([]);
    setSightings([]);
    setNotableSightings([]);
    setFetchedAt(null);
    setInatSightings([]);
    setInatFetchedAt(null);
  }

  async function load(circleCode: string, lat: number, lng: number, radiusMiles: number) {
    const request = ++latestRequestRef.current;
    setIsBusy(true);
    setStatus(null);
    try {
      const loaded = await loadSightings(ebirdApiKey, { circleCode, lat, lng, radiusMiles }, backDays);
      if (request !== latestRequestRef.current) return;
      setHotspots(loaded.ebird?.hotspots ?? []);
      setSightings(loaded.ebird?.sightings ?? []);
      setNotableSightings(loaded.ebird?.notableSightings ?? []);
      setFetchedAt(loaded.ebird?.fetchedAt ?? null);
      setInatSightings(loaded.inatSightings);
      setInatFetchedAt(loaded.inatFetchedAt);
      setStatus(loaded.status);
    } catch (err) {
      if (request === latestRequestRef.current) setStatus(describeError(err));
    } finally {
      setIsBusy(false);
    }
  }

  return {
    backDays,
    setBackDays,
    hotspots,
    sightings,
    notableSightings,
    fetchedAt,
    inatSightings,
    inatFetchedAt,
    isBusy,
    clear,
    load,
  };
}

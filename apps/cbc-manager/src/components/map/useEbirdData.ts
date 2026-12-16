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
    if (!ebirdApiKey) {
      setStatus('Add your free eBird API key on the Help & API Keys tab first.');
      return;
    }
    const request = ++latestRequestRef.current;
    setIsBusy(true);
    setStatus(null);
    try {
      const [hotspotList, sightingList, notable, inat] = await Promise.all([
        fetchHotspotsInCircle(ebirdApiKey, lat, lng, radiusMiles),
        fetchRecentSightingsInCircle(ebirdApiKey, lat, lng, radiusMiles, backDays),
        // A notable failure alone still shows the hotspots and recent sightings.
        fetchRecentNotableSightingsInCircle(ebirdApiKey, lat, lng, radiusMiles, backDays).then(
          ({ items, fetchedAt }) => ({ items, fetchedAt, error: null }),
          (error: unknown) => ({ items: [], fetchedAt: null, error })
        ),
        // iNaturalist is a separate source: its failure alone still shows eBird's data.
        fetchInatSightings(lat, lng, radiusMiles, backDays, EBIRD_DATA_LIFETIME_MS, null).then(
          (list): InatResult => ({ list, error: null }),
          (error: unknown): InatResult => ({ list: null, error })
        ),
      ]);
      if (request !== latestRequestRef.current) return;
      const hs = hotspotList.items;
      const groups = groupNotableSightings(sightingList.items, notable.items);
      setHotspots(hs);
      setSightings(groups.recent);
      setNotableSightings(groups.notable);
      setFetchedAt(Math.min(hotspotList.fetchedAt, sightingList.fetchedAt, notable.fetchedAt ?? Infinity));
      const inatSpecies = inat.list ? latestOfEachSpecies(inat.list.sightings) : [];
      setInatSightings(inatSpecies);
      setInatFetchedAt(inat.list?.fetchedAt ?? null);
      const found =
        notable.error === null
          ? `Found ${hs.length} hotspots, ${groups.notable.length} notable species, and ${groups.recent.length} other recent species inside ${circleCode}.`
          : `Found ${hs.length} hotspots and ${groups.recent.length} recent species inside ${circleCode}. Notable sightings did not load: ${describeError(notable.error)}`;
      setStatus(
        `${found} ${inatStatusText(inat, inatSpecies.length)} Hover any icon for details or click to open it. Data from eBird.org and iNaturalist. Saved hotspots are kept for the day, sightings for 6 hours.`
      );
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

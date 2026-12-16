import { useRef, useState } from 'react';
import { describeError } from '../../services/describeError.ts';
import {
  fetchHotspotsInCircle,
  fetchRecentNotableSightingsInCircle,
  fetchRecentSightingsInCircle,
  type EbirdHotspot,
  type EbirdObservation,
} from '@birdspotter/birding-core/ebird.ts';
import { groupNotableSightings } from './notableSightings.ts';

interface EbirdDataOptions {
  readonly ebirdApiKey: string;
  readonly setStatus: (message: string | null) => void;
}

export function useEbirdData({ ebirdApiKey, setStatus }: EbirdDataOptions) {
  const [backDays, setBackDays] = useState(7);
  const [hotspots, setHotspots] = useState<readonly EbirdHotspot[]>([]);
  const [sightings, setSightings] = useState<readonly EbirdObservation[]>([]);
  const [notableSightings, setNotableSightings] = useState<readonly EbirdObservation[]>([]);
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
      const [hotspotList, sightingList, notable] = await Promise.all([
        fetchHotspotsInCircle(ebirdApiKey, lat, lng, radiusMiles),
        fetchRecentSightingsInCircle(ebirdApiKey, lat, lng, radiusMiles, backDays),
        // A notable failure alone still shows the hotspots and recent sightings.
        fetchRecentNotableSightingsInCircle(ebirdApiKey, lat, lng, radiusMiles, backDays).then(
          ({ items, fetchedAt }) => ({ items, fetchedAt, error: null }),
          (error: unknown) => ({ items: [], fetchedAt: null, error })
        ),
      ]);
      if (request !== latestRequestRef.current) return;
      const hs = hotspotList.items;
      const groups = groupNotableSightings(sightingList.items, notable.items);
      setHotspots(hs);
      setSightings(groups.recent);
      setNotableSightings(groups.notable);
      setFetchedAt(Math.min(hotspotList.fetchedAt, sightingList.fetchedAt, notable.fetchedAt ?? Infinity));
      const found =
        notable.error === null
          ? `Found ${hs.length} hotspots, ${groups.notable.length} notable species, and ${groups.recent.length} other recent species inside ${circleCode}.`
          : `Found ${hs.length} hotspots and ${groups.recent.length} recent species inside ${circleCode}. Notable sightings did not load: ${describeError(notable.error)}`;
      setStatus(
        `${found} Hover any icon for details or click to open in eBird. Data from eBird.org. Saved hotspots are kept for the day, sightings for 6 hours.`
      );
    } catch (err) {
      if (request === latestRequestRef.current) setStatus(describeError(err));
    } finally {
      setIsBusy(false);
    }
  }

  return { backDays, setBackDays, hotspots, sightings, notableSightings, fetchedAt, isBusy, clear, load };
}

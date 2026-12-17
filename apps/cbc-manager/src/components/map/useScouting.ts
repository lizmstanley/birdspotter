import { useRef, useState } from 'react';
import { searchCircles, withCirclePageDetails, type CircleSearchResult } from '../../services/circleSearch.ts';
import { parseTypedCoordinates } from '../../services/circleCenter.ts';
import { describeError } from '../../services/describeError.ts';
import type { ScoutTarget } from './types.ts';

interface ScoutingOptions {
  readonly setStatus: (message: string | null) => void;
  readonly clearEbirdResults: () => void;
}

function coordinatesName(lat: number, lng: number): string {
  return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
}

export function movedScoutTarget(prev: ScoutTarget, lat: number, lng: number): ScoutTarget {
  // A target named by its coordinates keeps naming where it is.
  const isNamedByCoordinates = prev.name === coordinatesName(prev.lat, prev.lng);
  return { ...prev, lat, lng, name: isNamedByCoordinates ? coordinatesName(lat, lng) : prev.name };
}

export function useScouting({ setStatus, clearEbirdResults }: ScoutingOptions) {
  const [target, setTarget] = useState<ScoutTarget | null>(null);
  const [fitKey, setFitKey] = useState(0);
  const [query, setQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [results, setResults] = useState<CircleSearchResult[]>([]);
  const [error, setError] = useState<string | null>(null);
  const latestPreviewRef = useRef(0);

  function scout(next: ScoutTarget, message: string, shouldFit: boolean) {
    latestPreviewRef.current += 1;
    setTarget(next);
    if (shouldFit) setFitKey((k) => k + 1);
    setResults([]);
    setError(null);
    clearEbirdResults();
    setStatus(message);
  }

  function movePin(lat: number, lng: number) {
    setTarget((prev) => (prev ? movedScoutTarget(prev, lat, lng) : prev));
  }

  function scoutPoint(lat: number, lng: number) {
    const name = coordinatesName(lat, lng);
    scout(
      { code: 'SCOUT', name, lat, lng },
      `Scouting 15-mile circle at ${name}. Drag the red pin or click "Load Hotspots & Sightings".`,
      true
    );
  }

  function scoutClickedPoint(lat: number, lng: number) {
    const name = coordinatesName(lat, lng);
    scout(
      { code: 'SCOUT', name, lat: Number(lat.toFixed(5)), lng: Number(lng.toFixed(5)), isClickedOnMap: true },
      `Scouting 15-mile circle at ${name}. Click elsewhere or drag the red pin to move it, then click "Load Hotspots & Sightings".`,
      false
    );
  }

  async function search() {
    if (isSearching) return;
    const coordinates = parseTypedCoordinates(query);
    if (coordinates.kind === 'point') {
      scoutPoint(coordinates.lat, coordinates.lng);
      return;
    }
    if (coordinates.kind === 'out-of-range') {
      setError('Latitude must be between -90 and 90 and longitude between -180 and 180 (e.g. 46.79, -92.10).');
      return;
    }
    if (query.trim().length < 2) {
      setError('Enter a circle name, code, or town (e.g. Isabella, MN or Duluth, MN).');
      return;
    }
    setIsSearching(true);
    setError(null);
    try {
      const found = await searchCircles(query);
      setResults(found);
      if (found.length === 0) {
        setError('No matching circles or places found. Try adding a state (e.g. "Isabella, MN").');
      }
    } catch (err) {
      setError(describeError(err));
    } finally {
      setIsSearching(false);
    }
  }

  async function preview(result: CircleSearchResult) {
    const request = ++latestPreviewRef.current;
    setIsSearching(true);
    setError(null);
    try {
      const r = await withCirclePageDetails(result);
      if (request !== latestPreviewRef.current) return;
      const circle = r.source === 'audubon' ? r : undefined;
      setQuery('');
      scout(
        {
          code: r.code,
          name: r.name,
          state: r.state,
          lat: r.lat,
          lng: r.lng,
          countDate: circle?.countDate,
          audubonUrl: circle?.joinUrl,
          audubonOrigin: circle ? { code: circle.code, lat: circle.lat, lng: circle.lng } : undefined,
        },
        `Scouting ${r.code} — ${r.name}. Drag the red pin to test new circle placements, then click "Load Hotspots & Sightings".`,
        true
      );
    } catch (err) {
      if (request === latestPreviewRef.current) setError(describeError(err));
    } finally {
      setIsSearching(false);
    }
  }

  function scoutMyLocation() {
    if (!navigator.geolocation) {
      setError('Geolocation is not supported by your browser.');
      return;
    }
    setError(null);
    const request = ++latestPreviewRef.current;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (request !== latestPreviewRef.current) return;
        scout(
          {
            code: 'SCOUT',
            name: 'My Current Location',
            lat: Number(pos.coords.latitude.toFixed(5)),
            lng: Number(pos.coords.longitude.toFixed(5)),
          },
          'Scouting 15-mile circle at your current location. Drag the red pin or click "Load Hotspots & Sightings".',
          true
        );
      },
      (err) => setError(`Location error: ${err.message}`)
    );
  }

  return {
    target,
    fitKey,
    query,
    setQuery,
    isSearching,
    results,
    error,
    movePin,
    search,
    preview,
    scoutMyLocation,
    scoutClickedPoint,
  };
}

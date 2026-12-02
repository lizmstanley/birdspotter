import { useRef, useState } from 'react';
import { searchCircles, withCirclePageDetails, type CircleSearchResult } from '../../services/circleSearch.ts';
import { parseTypedCoordinates } from '../../services/circleCenter.ts';
import { describeError } from '../../services/describeError.ts';
import type { DrawnPoint } from './drawnCircle.ts';
import type { ScoutTarget } from './types.ts';

interface ScoutingOptions {
  readonly setStatus: (message: string | null) => void;
  readonly clearEbirdResults: () => void;
}

export function useScouting({ setStatus, clearEbirdResults }: ScoutingOptions) {
  const [target, setTarget] = useState<ScoutTarget | null>(null);
  const [query, setQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [results, setResults] = useState<CircleSearchResult[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const latestPreviewRef = useRef(0);

  function exit() {
    latestPreviewRef.current += 1;
    setTarget(null);
    setResults([]);
    setError(null);
    setIsDrawing(false);
    clearEbirdResults();
    setStatus(null);
  }

  function scout(next: ScoutTarget, message: string) {
    latestPreviewRef.current += 1;
    setTarget(next);
    setResults([]);
    setError(null);
    setIsDrawing(false);
    clearEbirdResults();
    setStatus(message);
  }

  function clearTarget() {
    setTarget(null);
  }

  function movePin(lat: number, lng: number) {
    setTarget((prev) => (prev ? { ...prev, lat, lng } : prev));
  }

  function scoutPoint(lat: number, lng: number) {
    const name = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    scout({ code: 'SCOUT', name, lat, lng }, `Scouting 15-mile circle at ${name}. Drag the red pin or click "Load Hotspots & Sightings".`);
  }

  function toggleDrawing() {
    if (isDrawing) {
      cancelDrawing();
      return;
    }
    latestPreviewRef.current += 1;
    setIsDrawing(true);
    setStatus('Press on the map where the center goes and drag out to the edge. Press Esc to cancel.');
  }

  function cancelDrawing() {
    setIsDrawing(false);
    setStatus(null);
  }

  function scoutDrawnCircle(center: DrawnPoint, radiusMiles: number) {
    scout(
      { code: 'SCOUT', name: 'Drawn circle', lat: center.lat, lng: center.lng, radiusMiles },
      `Scouting a ${radiusMiles * 2}-mile circle you drew. Drag the red pin to move it, or click "Load Hotspots & Sightings".`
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
      setError(err instanceof Error ? err.message : String(err));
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
          compilerName: circle?.compilerName,
          compilerEmail: circle?.compilerEmail,
          countDate: circle?.countDate,
          audubonUrl: circle?.joinUrl,
        },
        `Scouting ${r.code} — ${r.name}. Drag the red pin to test new circle placements, then click "Load Hotspots & Sightings".`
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
          'Scouting 15-mile circle at your current location. Drag the red pin or click "Load Hotspots & Sightings".'
        );
      },
      (err) => setError(`Location error: ${err.message}`)
    );
  }

  return {
    target,
    query,
    setQuery,
    isSearching,
    results,
    error,
    isDrawing,
    exit,
    clearTarget,
    movePin,
    search,
    preview,
    scoutMyLocation,
    toggleDrawing,
    cancelDrawing,
    scoutDrawnCircle,
  };
}

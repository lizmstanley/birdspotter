import { useEffect, type RefObject } from 'react';
import type * as maplibregl from 'maplibre-gl';
import type { EbirdHotspot, EbirdObservation } from '@birdspotter/birding-core/ebird.ts';
import { addHotspotMarker, addNotableSightingMarker, addSightingMarker } from './markers.ts';

interface EbirdMarkersOptions {
  readonly mapRef: RefObject<maplibregl.Map | null>;
  readonly mapReady: boolean;
  readonly hotspots: readonly EbirdHotspot[];
  readonly sightings: readonly EbirdObservation[];
  readonly notableSightings: readonly EbirdObservation[];
  readonly showHotspots: boolean;
  readonly showSightings: boolean;
  readonly showNotableSightings: boolean;
}

function useMarkers<T>(
  mapRef: RefObject<maplibregl.Map | null>,
  mapReady: boolean,
  items: readonly T[],
  isShown: boolean,
  addMarker: (map: maplibregl.Map, item: T) => maplibregl.Marker
) {
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !isShown) return;
    const markers = items.map((item) => addMarker(map, item));
    return () => markers.forEach((m) => m.remove());
  }, [mapRef, mapReady, items, isShown, addMarker]);
}

export function useEbirdMarkers({
  mapRef,
  mapReady,
  hotspots,
  sightings,
  notableSightings,
  showHotspots,
  showSightings,
  showNotableSightings,
}: EbirdMarkersOptions) {
  useMarkers(mapRef, mapReady, hotspots, showHotspots, addHotspotMarker);
  useMarkers(mapRef, mapReady, sightings, showSightings, addSightingMarker);
  useMarkers(mapRef, mapReady, notableSightings, showNotableSightings, addNotableSightingMarker);
}

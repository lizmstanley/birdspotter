import { useEffect, type RefObject } from 'react';
import type * as maplibregl from 'maplibre-gl';
import type { EbirdHotspot, EbirdObservation } from '@birdspotter/birding-core/ebird.ts';
import type { InatSighting } from '@birdspotter/birding-core/inaturalist.ts';
import { addHotspotMarker, addInatSightingMarker, addNotableSightingMarker, addSightingMarker } from './markers.ts';

interface EbirdMarkersOptions {
  readonly mapRef: RefObject<maplibregl.Map | null>;
  readonly mapReady: boolean;
  readonly hotspots: readonly EbirdHotspot[];
  readonly sightings: readonly EbirdObservation[];
  readonly notableSightings: readonly EbirdObservation[];
  readonly inatSightings: readonly InatSighting[];
  readonly showHotspots: boolean;
  readonly showSightings: boolean;
  readonly showNotableSightings: boolean;
  readonly showInatSightings: boolean;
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
  inatSightings,
  showHotspots,
  showSightings,
  showNotableSightings,
  showInatSightings,
}: EbirdMarkersOptions) {
  useMarkers(mapRef, mapReady, hotspots, showHotspots, addHotspotMarker);
  useMarkers(mapRef, mapReady, sightings, showSightings, addSightingMarker);
  useMarkers(mapRef, mapReady, notableSightings, showNotableSightings, addNotableSightingMarker);
  useMarkers(mapRef, mapReady, inatSightings, showInatSightings, addInatSightingMarker);
}

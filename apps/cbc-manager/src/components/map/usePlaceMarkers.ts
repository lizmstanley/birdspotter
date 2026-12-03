import { useEffect, type RefObject } from 'react';
import type * as maplibregl from 'maplibre-gl';
import { addPlaceMarker } from './markers.ts';
import type { AreaBoundaryItem } from './types.ts';

interface PlaceMarkerOptions {
  readonly mapRef: RefObject<maplibregl.Map | null>;
  readonly mapReady: boolean;
  /** Imported points, each with a Point geometry */
  readonly places: readonly AreaBoundaryItem[];
  readonly isHidden: boolean;
}

export function usePlaceMarkers({ mapRef, mapReady, places, isHidden }: PlaceMarkerOptions) {
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || isHidden) return;
    const markers = places.map((place) =>
      addPlaceMarker(map, place.label ?? place.code, place.boundary_geojson.coordinates as [number, number])
    );
    return () => markers.forEach((m) => m.remove());
  }, [mapRef, mapReady, places, isHidden]);
}

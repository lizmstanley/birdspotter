import { useEffect, type RefObject } from 'react';
import type * as maplibregl from 'maplibre-gl';
import { buildCirclePolygon } from '@birdspotter/birding-core/ebird.ts';
import { CIRCLE_SOURCE } from './mapLayers.ts';

interface CircleLayerOptions {
  readonly mapRef: RefObject<maplibregl.Map | null>;
  readonly markerRef: RefObject<maplibregl.Marker | null>;
  readonly mapReady: boolean;
  readonly lat: number;
  readonly lng: number;
  readonly radiusMiles: number;
  readonly isCircleShown: boolean;
}

export interface CircleOverlay {
  readonly lat: number;
  readonly lng: number;
  readonly radiusMiles: number;
  readonly isShown: boolean;
}

export function showCircle(map: maplibregl.Map, marker: maplibregl.Marker, circle: CircleOverlay) {
  marker.setLngLat([circle.lng, circle.lat]);
  marker.getElement().style.display = circle.isShown ? '' : 'none';

  const src = map.getSource(CIRCLE_SOURCE) as maplibregl.GeoJSONSource | undefined;
  if (!src) return;
  const data = circle.isShown
    ? buildCirclePolygon(circle.lng, circle.lat, circle.radiusMiles)
    : { type: 'FeatureCollection' as const, features: [] };
  src.setData(data as never);
}

export function useCircleLayer({
  mapRef,
  markerRef,
  mapReady,
  lat,
  lng,
  radiusMiles,
  isCircleShown,
}: CircleLayerOptions) {
  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!map || !marker || !mapReady) return;

    showCircle(map, marker, { lat, lng, radiusMiles, isShown: isCircleShown });
  }, [mapRef, markerRef, mapReady, lat, lng, radiusMiles, isCircleShown]);

  // Fit only when the circle itself moves or changes size, not when it is toggled.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const ring = buildCirclePolygon(lng, lat, radiusMiles).geometry.coordinates[0];
    const lngs = ring.map(([ringLng]) => ringLng);
    const lats = ring.map(([, ringLat]) => ringLat);
    map.fitBounds(
      [
        [Math.min(...lngs), Math.min(...lats)],
        [Math.max(...lngs), Math.max(...lats)],
      ],
      { padding: 24, essential: true }
    );
  }, [mapRef, mapReady, lat, lng, radiusMiles]);
}

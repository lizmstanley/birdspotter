import { useEffect, type RefObject } from 'react';
import type * as maplibregl from 'maplibre-gl';
import { buildCirclePolygon } from '@birdspotter/birding-core/ebird.ts';
import { useLatest } from '@birdspotter/birding-core/useLatest.ts';
import { CIRCLE_SOURCE } from './mapLayers.ts';

interface CircleLayerOptions {
  readonly mapRef: RefObject<maplibregl.Map | null>;
  readonly markerRef: RefObject<maplibregl.Marker | null>;
  readonly mapReady: boolean;
  readonly lat: number;
  readonly lng: number;
  readonly radiusMiles: number;
  readonly isCircleShown: boolean;
  /** When set, fits bounds on ready and when this key changes; omit to fit on every center or radius change. */
  readonly fitKey?: number;
}

export function setCircleSourceData(
  map: maplibregl.Map,
  lat: number,
  lng: number,
  radiusMiles: number,
  isCircleShown: boolean
): void {
  const src = map.getSource(CIRCLE_SOURCE) as maplibregl.GeoJSONSource | undefined;
  if (!src) return;
  const data = isCircleShown
    ? buildCirclePolygon(lng, lat, radiusMiles)
    : { type: 'FeatureCollection' as const, features: [] };
  src.setData(data as never);
}

function fitCircleBounds(map: maplibregl.Map, lat: number, lng: number, radiusMiles: number): void {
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
}

export function useCircleLayer({
  mapRef,
  markerRef,
  mapReady,
  lat,
  lng,
  radiusMiles,
  isCircleShown,
  fitKey,
}: CircleLayerOptions) {
  const latestCircleRef = useLatest({ lat, lng, radiusMiles });
  const shouldAutoFit = fitKey === undefined;

  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!map || !marker) return;

    // Before the map loads too, so a hidden pin never shows while the tiles come in.
    marker.setLngLat([lng, lat]);
    marker.getElement().style.display = isCircleShown ? '' : 'none';

    if (!mapReady) return;
    setCircleSourceData(map, lat, lng, radiusMiles, isCircleShown);
  }, [mapRef, markerRef, mapReady, lat, lng, radiusMiles, isCircleShown]);

  // Fit only when the circle itself moves or changes size, not when it is toggled.
  useEffect(() => {
    const map = mapRef.current;
    if (!shouldAutoFit || !map || !mapReady) return;
    fitCircleBounds(map, lat, lng, radiusMiles);
  }, [mapRef, mapReady, shouldAutoFit, lat, lng, radiusMiles]);

  useEffect(() => {
    const map = mapRef.current;
    if (shouldAutoFit || !map || !mapReady) return;
    const current = latestCircleRef.current;
    fitCircleBounds(map, current.lat, current.lng, current.radiusMiles);
  }, [mapRef, mapReady, shouldAutoFit, fitKey, latestCircleRef]);
}

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { Polygon } from 'geojson';
import type * as maplibregl from 'maplibre-gl';
import { loadCircleList, type ListedCircle } from '@birdspotter/birding-core/audubonCircleList.ts';
import { buildCirclePolygon } from '@birdspotter/birding-core/ebird.ts';
import { distanceMiles, type LngLat } from '@birdspotter/birding-core/nearby.ts';
import { useLatest } from '@birdspotter/birding-core/useLatest.ts';
import { describeError } from '../../services/describeError.ts';
import { CIRCLE_FILL_LAYER, NEARBY_CIRCLES_SOURCE, addNearbyCircleLayers } from './mapLayers.ts';
import { addNearbyCircleLabelMarker, type NearbyCircleLabelHandle } from './markers.ts';
import {
  buildNearbyCircleFeatures,
  selectNearbyAudubonCircles,
  type ViewportWindow,
} from './nearbyAudubonCircles.ts';
import type { ScoutTarget } from './types.ts';

export type NearbyCircleListStatus = 'loading' | 'ready' | 'error';

interface NearbyAudubonCirclesOptions {
  readonly mapRef: RefObject<maplibregl.Map | null>;
  readonly mapReady: boolean;
  readonly target: ScoutTarget | null;
  readonly isShown: boolean;
  readonly radiusMiles: number;
  readonly onNotice: (message: string) => void;
}

function readViewport(map: maplibregl.Map): ViewportWindow {
  const bounds = map.getBounds();
  const center = bounds.getCenter();
  const ne = bounds.getNorthEast();
  const centerPoint: LngLat = [center.lng, center.lat];
  return {
    center: centerPoint,
    radiusMiles: distanceMiles(centerPoint, [ne.lng, ne.lat]),
    zoom: map.getZoom(),
  };
}

function circleMarkerKey(circle: ListedCircle): string {
  return `${circle.code}:${circle.lat}:${circle.lng}`;
}

export function useNearbyAudubonCircles({
  mapRef,
  mapReady,
  target,
  isShown,
  radiusMiles,
  onNotice,
}: NearbyAudubonCirclesOptions) {
  const [listStatus, setListStatus] = useState<NearbyCircleListStatus>('loading');
  const [counts, setCounts] = useState({ total: 0, overlapping: 0 });
  const circlesRef = useRef<readonly ListedCircle[]>([]);
  const polygonCacheRef = useRef<Map<string, Polygon>>(new Map());
  const markersRef = useRef<Map<string, NearbyCircleLabelHandle>>(new Map());
  const activeDragCenterRef = useRef<LngLat | null>(null);

  const mapReadyRef = useLatest(mapReady);
  const targetRef = useLatest(target);
  const isShownRef = useLatest(isShown);
  const radiusMilesRef = useLatest(radiusMiles);
  const listStatusRef = useLatest(listStatus);
  const onNoticeRef = useLatest(onNotice);

  useEffect(() => {
    let isCancelled = false;
    loadCircleList().then(
      (circles) => {
        if (isCancelled) return;
        circlesRef.current = circles;
        polygonCacheRef.current.clear();
        setListStatus('ready');
      },
      (err: unknown) => {
        if (isCancelled) return;
        setListStatus('error');
        onNoticeRef.current(`Could not load nearby Audubon circles: ${describeError(err)}`);
      }
    );
    return () => {
      isCancelled = true;
    };
  }, [onNoticeRef]);

  const syncOverlay = useCallback(() => {
    const map = mapRef.current;
    if (!map || !mapReadyRef.current) return;

    if (!map.getSource(NEARBY_CIRCLES_SOURCE)) {
      const beforeId = map.getLayer(CIRCLE_FILL_LAYER) ? CIRCLE_FILL_LAYER : undefined;
      addNearbyCircleLayers(map, beforeId);
    }

    const src = map.getSource(NEARBY_CIRCLES_SOURCE) as maplibregl.GeoJSONSource | undefined;
    if (!isShownRef.current || listStatusRef.current !== 'ready') {
      src?.setData({ type: 'FeatureCollection', features: [] } as never);
      for (const handle of markersRef.current.values()) handle.remove();
      markersRef.current.clear();
      setCounts((prev) => (prev.total === 0 && prev.overlapping === 0 ? prev : { total: 0, overlapping: 0 }));
      return;
    }

    const currentTarget = targetRef.current;
    const scoutCenter: LngLat | null =
      activeDragCenterRef.current ?? (currentTarget ? [currentTarget.lng, currentTarget.lat] : null);
    const radius = radiusMilesRef.current;
    const nearby = selectNearbyAudubonCircles(circlesRef.current, {
      scoutCenter,
      audubonOrigin: currentTarget?.audubonOrigin ?? null,
      viewport: readViewport(map),
      circleRadiusMiles: radius,
    });

    const data = buildNearbyCircleFeatures(nearby, radius, (circle) => {
      const key = `${circleMarkerKey(circle)}:${radius}`;
      const cached = polygonCacheRef.current.get(key);
      if (cached) return cached;
      const polygon = buildCirclePolygon(circle.lng, circle.lat, radius).geometry;
      polygonCacheRef.current.set(key, polygon);
      return polygon;
    });
    src?.setData(data as never);

    const nextKeys = new Set(nearby.map(({ circle }) => circleMarkerKey(circle)));
    for (const [key, handle] of markersRef.current) {
      if (!nextKeys.has(key)) {
        handle.remove();
        markersRef.current.delete(key);
      }
    }
    for (const { circle, isOverlapping } of nearby) {
      const key = circleMarkerKey(circle);
      const existing = markersRef.current.get(key);
      if (existing) {
        existing.update(isOverlapping);
      } else {
        markersRef.current.set(key, addNearbyCircleLabelMarker(map, circle, isOverlapping));
      }
    }

    const total = nearby.length;
    const overlapping = nearby.filter((item) => item.isOverlapping).length;
    setCounts((prev) => (prev.total === total && prev.overlapping === overlapping ? prev : { total, overlapping }));
  }, [mapRef, mapReadyRef, isShownRef, listStatusRef, targetRef, radiusMilesRef]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    map.on('moveend', syncOverlay);
    return () => {
      map.off('moveend', syncOverlay);
    };
  }, [mapRef, mapReady, syncOverlay]);

  useEffect(() => {
    syncOverlay();
  }, [mapReady, listStatus, target, isShown, radiusMiles, syncOverlay]);

  useEffect(() => {
    const markers = markersRef.current;
    return () => {
      for (const handle of markers.values()) handle.remove();
      markers.clear();
    };
  }, []);

  const updateForDrag = useCallback(
    (lat: number, lng: number) => {
      activeDragCenterRef.current = [lng, lat];
      syncOverlay();
    },
    [syncOverlay]
  );

  const clearDrag = useCallback(() => {
    activeDragCenterRef.current = null;
  }, []);

  return {
    status: listStatus,
    count: counts.total,
    overlapCount: counts.overlapping,
    updateForDrag,
    clearDrag,
  };
}

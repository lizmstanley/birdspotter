import { useEffect, useRef, useState } from 'react';
import type { Map as MapLibreMap } from 'maplibre-gl';
import type { LngLat } from '@birdspotter/birding-core/nearby.ts';
import { isCenterOnPoint } from './searchHere.ts';

interface SearchHereLook {
  readonly isMoving: boolean;
  readonly isPillShown: boolean;
}

function isMapCenterOn(map: MapLibreMap, point: LngLat | null): boolean {
  return isCenterOnPoint(map.project(map.getCenter()), point && map.project({ lng: point[0], lat: point[1] }));
}

/**
 * The pill shows once the map has moved since it opened, while its center is off the point the lists use. It shows
 * only when a move ends with the camera still, so an animated move, such as following the person, does not flash the
 * pill on its way to that point. A resize, from a layout change or a turned phone, is not a move.
 * @param point where the lists measure from; null when there is no such point yet
 */
export function useSearchHere(map: MapLibreMap | null, point: LngLat | null): SearchHereLook {
  const [isMoving, setIsMoving] = useState(false);
  const [hasMoved, setHasMoved] = useState(false);
  const [isOnPoint, setIsOnPoint] = useState(false);
  // A ref, so a new location fix every second does not drop a check a move just scheduled.
  const pointRef = useRef(point);

  useEffect(() => {
    if (!map) return;
    let isResizeMove = false;
    let pendingCheck = 0;
    const checkCenter = (isMoveCounted: boolean) => {
      if (map.isMoving()) return;
      if (isMoveCounted) setHasMoved(true);
      setIsOnPoint(isMapCenterOn(map, pointRef.current));
    };
    const startMove = () => {
      isResizeMove = false;
      setIsMoving(true);
    };
    // A resize opens a move of its own only while the camera is still; during a pan it fires alone.
    const markResize = () => {
      if (!map.isMoving()) isResizeMove = true;
    };
    const endMove = () => {
      setIsMoving(false);
      const isMoveCounted = !isResizeMove;
      // A new location fix stops a running animation, which ends one move just before the next starts.
      cancelAnimationFrame(pendingCheck);
      pendingCheck = requestAnimationFrame(() => checkCenter(isMoveCounted));
    };
    map.on('movestart', startMove);
    map.on('resize', markResize);
    map.on('moveend', endMove);
    return () => {
      cancelAnimationFrame(pendingCheck);
      map.off('movestart', startMove);
      map.off('resize', markResize);
      map.off('moveend', endMove);
    };
  }, [map]);

  // A new point only hides the pill. Near me changes the point before the camera starts toward it.
  useEffect(() => {
    pointRef.current = point;
    if (!map) return;
    const check = requestAnimationFrame(() => {
      if (isMapCenterOn(map, point)) setIsOnPoint(true);
    });
    return () => cancelAnimationFrame(check);
  }, [map, point]);

  return { isMoving, isPillShown: hasMoved && !isOnPoint };
}

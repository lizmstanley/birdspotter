import { useEffect, type RefObject } from 'react';
import type * as maplibregl from 'maplibre-gl';
import { useLatest } from '@birdspotter/birding-core/useLatest.ts';

interface MapClickOptions {
  readonly mapRef: RefObject<maplibregl.Map | null>;
  readonly mapReady: boolean;
  readonly onClick: (lat: number, lng: number) => void;
}

/** Calls `onClick` for a click on the map itself, not on a marker, popup, or control. Turns off double-click zoom. */
export function useMapClick({ mapRef, mapReady, onClick }: MapClickOptions) {
  const onClickRef = useLatest(onClick);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    // MapLibre fires a map click for a click on a marker too, which is how a marker opens its popup.
    const onMapClick = (event: maplibregl.MapMouseEvent) => {
      if (event.originalEvent.target !== map.getCanvas()) return;
      // A click on a copy of the world past the date line reads as, say, longitude 181.
      const { lat, lng } = event.lngLat.wrap();
      onClickRef.current(lat, lng);
    };
    // A double-click zoom sends two clicks first, and each would act.
    map.doubleClickZoom.disable();
    map.on('click', onMapClick);
    return () => {
      map.off('click', onMapClick);
      map.doubleClickZoom.enable();
    };
  }, [mapRef, mapReady, onClickRef]);
}

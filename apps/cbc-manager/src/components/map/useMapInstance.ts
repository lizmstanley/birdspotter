import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import { BASEMAP_STYLE_URL, fallBackToBlankBasemap } from '@birdspotter/birding-core/basemap.ts';
import { setUpMapWorker } from '@birdspotter/birding-core/mapWorker.ts';
import { addAreaLayers, addCircleLayers } from './mapLayers.ts';
import { useLatest } from '@birdspotter/birding-core/useLatest.ts';

interface MapInstanceOptions {
  readonly centerLat: number;
  readonly centerLng: number;
  /** Given, called live as the draggable center pin moves. */
  readonly onPinDrag?: (lat: number, lng: number) => void;
  /** Given, the center pin can be dragged and this gets its new spot. Absent, the pin stays put. */
  readonly onPinDragged?: (lat: number, lng: number) => void;
  readonly onMapNotice: (message: string) => void;
}

/** Builds the map once. Layers exist once `mapReady` is true. */
export function useMapInstance({ centerLat, centerLng, onPinDrag, onPinDragged, onMapNotice }: MapInstanceOptions) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markerRef = useRef<maplibregl.Marker | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const onPinDragRef = useLatest(onPinDrag);
  const onPinDraggedRef = useLatest(onPinDragged);
  const onMapNoticeRef = useLatest(onMapNotice);
  const isPinDraggable = onPinDragged !== undefined;
  // Only a new map starts at the saved center; useCircleLayer moves the pin on an existing one.
  const centerRef = useLatest({ lat: centerLat, lng: centerLng });

  useEffect(() => {
    if (!containerRef.current) return;
    setMapReady(false);
    const center = centerRef.current;

    setUpMapWorker();
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: BASEMAP_STYLE_URL,
      center: [center.lng, center.lat],
      zoom: 10.5,
    });
    map.addControl(new maplibregl.NavigationControl(), 'top-right');
    mapRef.current = map;

    const centerMarker = new maplibregl.Marker({ draggable: isPinDraggable, color: '#dc2626' })
      .setLngLat([center.lng, center.lat])
      .addTo(map);
    centerMarker.getElement().style.zIndex = '4';
    markerRef.current = centerMarker;

    centerMarker.on('drag', () => {
      const { lng, lat } = centerMarker.getLngLat().wrap();
      onPinDragRef.current?.(Number(lat.toFixed(5)), Number(lng.toFixed(5)));
    });
    centerMarker.on('dragend', () => {
      const { lng, lat } = centerMarker.getLngLat().wrap();
      onPinDraggedRef.current?.(Number(lat.toFixed(5)), Number(lng.toFixed(5)));
    });

    fallBackToBlankBasemap(map);

    map.on('error', (ev) => {
      const msg = ev.error?.message || (typeof ev.error === 'string' ? ev.error : '');
      if (msg) onMapNoticeRef.current(`Map notice: ${msg}`);
    });

    map.on('load', () => {
      // Layers exist before any data arrives so data updates never race with tile loading.
      addCircleLayers(map);
      addAreaLayers(map);
      setMapReady(true);
    });

    return () => {
      centerMarker.remove();
      map.remove();
      mapRef.current = null;
    };
  }, [centerRef, onPinDragRef, onPinDraggedRef, onMapNoticeRef, isPinDraggable]);

  return { containerRef, mapRef, markerRef, mapReady };
}

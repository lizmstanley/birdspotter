import { useEffect, type RefObject } from 'react';
import type * as maplibregl from 'maplibre-gl';
import { useLatest } from '@birdspotter/birding-core/useLatest.ts';
import { drawnRadiusMiles, roundedCenter, type DrawnPoint } from './drawnCircle.ts';
import { showCircle, type CircleOverlay } from './useCircleLayer.ts';

interface DrawCircleOptions {
  readonly mapRef: RefObject<maplibregl.Map | null>;
  readonly markerRef: RefObject<maplibregl.Marker | null>;
  readonly mapReady: boolean;
  readonly isDrawing: boolean;
  /** What the map shows when drawing is cancelled. */
  readonly shownCircle: CircleOverlay;
  readonly onDrawn: (center: DrawnPoint, radiusMiles: number) => void;
  readonly onCancel: () => void;
}

// styles.css: crosshair, no touch scrolling, and markers that let a press through to the canvas.
const DRAWING_CLASS = 'is-drawing-circle';

function stopClick(event: MouseEvent) {
  event.stopPropagation();
}

/** While `isDrawing`, a press on the map sets the center and dragging sets the radius. */
export function useDrawCircle({
  mapRef,
  markerRef,
  mapReady,
  isDrawing,
  shownCircle,
  onDrawn,
  onCancel,
}: DrawCircleOptions) {
  const shownCircleRef = useLatest(shownCircle);
  const onDrawnRef = useLatest(onDrawn);
  const onCancelRef = useLatest(onCancel);

  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!map || !marker || !mapReady || !isDrawing) return;
    const canvas = map.getCanvas();
    const container = map.getCanvasContainer();
    let press: { pointerId: number; center: DrawnPoint } | null = null;

    const pointAt = (event: PointerEvent): DrawnPoint => {
      const rect = canvas.getBoundingClientRect();
      const { lat, lng } = map.unproject([event.clientX - rect.left, event.clientY - rect.top]);
      return { lat, lng };
    };

    const showDrawn = (center: DrawnPoint, event: PointerEvent) =>
      showCircle(map, marker, { ...center, radiusMiles: drawnRadiusMiles(center, pointAt(event)), isShown: true });

    function onPointerDown(event: PointerEvent) {
      if (press || !event.isPrimary || event.button !== 0) return;
      // Keeps MapLibre's mouse handlers, such as drag-rotate and box zoom, out of the gesture.
      event.preventDefault();
      press = { pointerId: event.pointerId, center: roundedCenter(pointAt(event)) };
      canvas.setPointerCapture(event.pointerId);
      showDrawn(press.center, event);
    }

    function onPointerMove(event: PointerEvent) {
      if (!press || event.pointerId !== press.pointerId) return;
      showDrawn(press.center, event);
    }

    function onPointerUp(event: PointerEvent) {
      if (!press || event.pointerId !== press.pointerId) return;
      const { center } = press;
      press = null;
      onDrawnRef.current(center, drawnRadiusMiles(center, pointAt(event)));
    }

    const showShownCircle = () => showCircle(map, marker, shownCircleRef.current);

    function onPointerCancel(event: PointerEvent) {
      if (!press || event.pointerId !== press.pointerId) return;
      press = null;
      showShownCircle();
      onCancelRef.current();
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onCancelRef.current();
    }

    map.dragPan.disable();
    container.classList.add(DRAWING_CLASS);
    // The click after a release would otherwise open the area under the pointer.
    container.addEventListener('click', stopClick, true);
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerCancel);
    window.addEventListener('keydown', onKeyDown);

    return () => {
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerCancel);
      window.removeEventListener('keydown', onKeyDown);
      // The release that ends drawing runs this before its click arrives.
      const unblockClicks = () => setTimeout(() => container.removeEventListener('click', stopClick, true), 0);
      if (press) {
        // Cancelled mid-drag: the release and its click are still to come.
        window.addEventListener('pointerup', unblockClicks, { once: true });
        window.addEventListener('pointercancel', unblockClicks, { once: true });
        if (mapRef.current === map) showShownCircle();
      } else {
        unblockClicks();
      }
      container.classList.remove(DRAWING_CLASS);
      map.dragPan.enable();
    };
  }, [mapRef, markerRef, mapReady, isDrawing, shownCircleRef, onDrawnRef, onCancelRef]);
}

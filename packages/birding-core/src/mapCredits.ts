import type { Map } from 'maplibre-gl';

// MapLibre's compact attribution adds this class the first time it has credits to show, and drops it only on a drag
// or a tap on (i).
const CREDITS_SHOWN_CLASS = 'maplibregl-compact-show';
const CREDITS_SELECTOR = '.maplibregl-ctrl-attrib';
const CREDITS_EVENTS = ['styledata', 'sourcedata'] as const;

/**
 * Folds the map credits to the (i) button the first time MapLibre opens them, now or as map data arrives. Call after
 * the attribution control is added, so this runs after the control's own data handlers.
 */
export function startCreditsFolded(map: Pick<Map, 'on' | 'off' | 'getContainer'>): void {
  const credits = map.getContainer().querySelector(CREDITS_SELECTOR);
  if (!credits) return;
  const fold = (): void => {
    if (!credits.classList.contains(CREDITS_SHOWN_CLASS)) return;
    credits.classList.remove(CREDITS_SHOWN_CLASS);
    for (const event of CREDITS_EVENTS) map.off(event, fold);
  };
  for (const event of CREDITS_EVENTS) map.on(event, fold);
  fold();
}

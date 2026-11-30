import type { FitBoundsOptions } from 'maplibre-gl';

/**
 * MapLibre replaces its default fit options whole, so its zoom cap of 15 is repeated here. Animation is off because
 * each fix while following would otherwise start a flight that redraws the map until it lands, which drains the
 * phone's battery over a day outdoors.
 */
export const FOLLOW_FIT_OPTIONS: Readonly<FitBoundsOptions> = Object.freeze({ maxZoom: 15, animate: false });

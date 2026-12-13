import type { Map as MapLibreMap } from 'maplibre-gl';
import type { FeatureCollection, Point } from 'geojson';
import { isPlaceTapped, nearestTappedFeature } from '@birdspotter/birding-core/placeLayers.ts';
import type { MicrohabitatSpot } from './microhabitats.ts';

export const SPOT_SOURCE = 'scout-spots';
const SPOT_LAYER = `${SPOT_SOURCE}-marker`;
const IMAGE_PREFIX = `${SPOT_SOURCE}-`;
const DEFAULT_MARKER = 'default';
const MARKER_SIZE_PX = 26;
const MARKER_PIXEL_RATIO = 2;
const ICON_GRID = 24;
const ICON_SIZE_PX = 16;
const MARKER_RING = '#ffffff';

interface SpotMarker {
  readonly color: string;
  /** SVG path data on a 24 by 24 grid, drawn as white strokes. */
  readonly icon: readonly string[];
}

/** One marker per kind the site publishes, in the site's colors and icons; a kind added later shows the plain marker. */
export const SPOT_MARKERS: Readonly<Record<string, SpotMarker>> = {
  groundwater_seep: { color: '#0284c7', icon: ['M12 3.2L6.8 9.2a7 7 0 1 0 10.4 0L12 3.2z'] },
  warm_water_outflow: {
    color: '#dc2626',
    icon: [
      'M2.5 7.5c1.8-1.4 3.7-1.4 5.5 0s3.7 1.4 5.5 0 3.7-1.4 5.5 0',
      'M2.5 12.5c1.8-1.4 3.7-1.4 5.5 0s3.7 1.4 5.5 0 3.7-1.4 5.5 0',
      'M2.5 17.5c1.8-1.4 3.7-1.4 5.5 0s3.7 1.4 5.5 0 3.7-1.4 5.5 0',
    ],
  },
  conifer_grove: { color: '#15803d', icon: ['M12 3L7 10h2.8L5.8 16.5h12.4L14.2 10H17L12 3z', 'M12 16.5V21'] },
  conifer_cemetery_roost: { color: '#7c3aed', icon: ['M19.5 14.2A7.5 7.5 0 0 1 9.8 4.5a7.5 7.5 0 1 0 9.7 9.7z'] },
  south_facing_wooded_bluff: { color: '#ea580c', icon: ['M3 19l6.5-11 4.2 6.8 2.3-3.3L21 19H3z'] },
  emergent_wetland: {
    color: '#0d9488',
    icon: ['M3 19h18', 'M8 19V8.5', 'M12 19V5', 'M16 19v-9', 'M8 14.5l-3-3', 'M16 14.5l3-3'],
  },
  // Darker than the site's #ca8a04, which the white icon and the street map do not stand out from.
  open_grass_brush_edge: {
    color: '#a16207',
    icon: [
      'M12 20V10',
      'M12 13c0-4.2 3.2-7.5 7.5-7.5 0 4.2-3.2 7.5-7.5 7.5',
      'M12 15.5c0-3.5-2.8-6.3-6.5-6.3 0 3.5 2.8 6.3 6.5 6.3',
    ],
  },
  landfill_gull_staging: {
    color: '#991b1b',
    icon: ['M12 4.5l8.5 4.2-8.5 4.3-8.5-4.3L12 4.5z', 'M3.5 13l8.5 4.2 8.5-4.2', 'M3.5 17.2l8.5 4.3 8.5-4.3'],
  },
  [DEFAULT_MARKER]: { color: '#334155', icon: ['M16 12a4 4 0 1 1-8 0a4 4 0 1 1 8 0z'] },
};

const NO_SPOTS: FeatureCollection<Point> = { type: 'FeatureCollection', features: [] };

/** @returns the marker's pixels, or null where the browser gives no 2D canvas */
function markerImage({ color, icon }: SpotMarker): ImageData | null {
  const size = MARKER_SIZE_PX * MARKER_PIXEL_RATIO;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.scale(MARKER_PIXEL_RATIO, MARKER_PIXEL_RATIO);
  context.beginPath();
  context.roundRect(1.5, 1.5, MARKER_SIZE_PX - 3, MARKER_SIZE_PX - 3, 6);
  context.fillStyle = color;
  context.fill();
  context.strokeStyle = MARKER_RING;
  context.lineWidth = 2;
  context.stroke();
  const inset = (MARKER_SIZE_PX - ICON_SIZE_PX) / 2;
  context.translate(inset, inset);
  context.scale(ICON_SIZE_PX / ICON_GRID, ICON_SIZE_PX / ICON_GRID);
  context.lineWidth = 2.1;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  for (const path of icon) context.stroke(new Path2D(path));
  return context.getImageData(0, 0, size, size);
}

function addSpotMarkers(map: MapLibreMap): void {
  for (const [kind, marker] of Object.entries(SPOT_MARKERS)) {
    const image = markerImage(marker);
    // With no canvas the spots draw nothing, and the rest of the map works as before.
    if (image) map.addImage(`${IMAGE_PREFIX}${kind}`, image, { pixelRatio: MARKER_PIXEL_RATIO });
  }
}

/** Adds each kind's marker, the spots source, and its marker layer, empty until spots are set. */
export function addSpotLayers(map: MapLibreMap): void {
  addSpotMarkers(map);
  map.addSource(SPOT_SOURCE, { type: 'geojson', data: NO_SPOTS });
  map.addLayer({
    id: SPOT_LAYER,
    type: 'symbol',
    source: SPOT_SOURCE,
    layout: {
      'icon-image': ['concat', IMAGE_PREFIX, ['get', 'marker']],
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
      'icon-size': ['interpolate', ['linear'], ['zoom'], 10.5, 0.55, 13, 1],
    },
  });
}

export function spotFeatures(spots: readonly MicrohabitatSpot[]): FeatureCollection<Point> {
  return {
    type: 'FeatureCollection',
    features: spots.map((spot) => ({
      type: 'Feature',
      properties: {
        id: spot.id,
        marker: Object.hasOwn(SPOT_MARKERS, spot.microhabitat) ? spot.microhabitat : DEFAULT_MARKER,
      },
      geometry: { type: 'Point', coordinates: [spot.lng, spot.lat] },
    })),
  };
}

/**
 * Picks the spot a tap lands on. An eBird place over a spot takes the tap, since its own popup answers it.
 * @param onPick receives the tapped spot's ID, or null for a tap away from every spot
 * @returns a function that stops handling taps
 */
export function handleSpotTaps(map: MapLibreMap, onPick: (spotId: string | null) => void): () => void {
  const subscription = map.on('click', ({ point }) => {
    if (isPlaceTapped(map, point)) {
      onPick(null);
      return;
    }
    const id: unknown = nearestTappedFeature(map, point, [SPOT_LAYER])?.properties.id;
    onPick(typeof id === 'string' ? id : null);
  });
  return () => subscription.unsubscribe();
}

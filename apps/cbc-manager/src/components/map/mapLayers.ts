import type { ExpressionSpecification, Map as MapLibreMap } from 'maplibre-gl';
import { CBC_DATA_CREDIT } from '@birdspotter/birding-core/audubonCircles.ts';
import type { DataCredit } from '@birdspotter/birding-core/dataCredits.ts';
import { escapeHtml } from './mapText.ts';

export const CIRCLE_SOURCE = 'cbc-circle';
export const CIRCLE_FILL_LAYER = 'cbc-circle-fill';
export const NEARBY_CIRCLES_SOURCE = 'cbc-nearby-circles';
export const AREAS_SOURCE = 'cbc-areas';
export const AREAS_FILL_LAYER = 'cbc-areas-fill';

const HOVER: ExpressionSpecification = ['boolean', ['feature-state', 'hover'], false];
const IS_OVERLAPPING: ExpressionSpecification = ['boolean', ['get', 'isOverlapping'], false];

function creditAttributionHtml(credit: DataCredit): string {
  return credit.parts
    .map((part) =>
      typeof part === 'string'
        ? escapeHtml(part)
        : `<a href="${escapeHtml(part.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(part.text)}</a>`
    )
    .join('');
}

function addEmptyGeoJsonSource(map: MapLibreMap, id: string, attribution?: string): void {
  map.addSource(id, {
    type: 'geojson',
    ...(attribution ? { attribution } : {}),
    data: { type: 'FeatureCollection', features: [] },
  });
}

export function addCircleLayers(map: MapLibreMap): void {
  addEmptyGeoJsonSource(map, CIRCLE_SOURCE);
  map.addLayer({
    id: CIRCLE_FILL_LAYER,
    type: 'fill',
    source: CIRCLE_SOURCE,
    paint: { 'fill-color': '#2563eb', 'fill-opacity': 0.08 },
  });
  map.addLayer({
    id: 'cbc-circle-outline',
    type: 'line',
    source: CIRCLE_SOURCE,
    paint: { 'line-color': '#1d4ed8', 'line-width': 3 },
  });
}

export function addNearbyCircleLayers(map: MapLibreMap, beforeId?: string): void {
  if (map.getSource?.(NEARBY_CIRCLES_SOURCE)) return;
  addEmptyGeoJsonSource(map, NEARBY_CIRCLES_SOURCE, creditAttributionHtml(CBC_DATA_CREDIT));
  const addLayer = (layer: Parameters<MapLibreMap['addLayer']>[0]) =>
    beforeId ? map.addLayer(layer, beforeId) : map.addLayer(layer);
  addLayer({
    id: 'cbc-nearby-circles-fill',
    type: 'fill',
    source: NEARBY_CIRCLES_SOURCE,
    paint: {
      'fill-color': ['case', IS_OVERLAPPING, '#ea580c', '#64748b'],
      'fill-opacity': ['case', IS_OVERLAPPING, 0.14, 0.05],
    },
  });
  addLayer({
    id: 'cbc-nearby-circles-outline',
    type: 'line',
    source: NEARBY_CIRCLES_SOURCE,
    filter: ['!=', ['get', 'isOverlapping'], true],
    paint: {
      'line-color': '#475569',
      'line-width': 1.75,
      'line-opacity': 0.7,
      'line-dasharray': [4, 3],
    },
  });
  addLayer({
    id: 'cbc-nearby-circles-overlap-outline',
    type: 'line',
    source: NEARBY_CIRCLES_SOURCE,
    filter: ['==', ['get', 'isOverlapping'], true],
    paint: {
      'line-color': '#ea580c',
      'line-width': 2.5,
      'line-opacity': 0.95,
    },
  });
}

export function addAreaLayers(map: MapLibreMap): void {
  addEmptyGeoJsonSource(map, AREAS_SOURCE);
  map.addLayer({
    id: AREAS_FILL_LAYER,
    type: 'fill',
    source: AREAS_SOURCE,
    paint: {
      'fill-color': ['get', 'fillColor'],
      'fill-opacity': ['case', HOVER, ['get', 'hoverOpacity'], ['get', 'fillOpacity']],
    },
  });
  map.addLayer({
    id: 'cbc-areas-outline-halo',
    type: 'line',
    source: AREAS_SOURCE,
    paint: {
      'line-color': '#ffffff',
      'line-width': ['case', HOVER, 6.5, 4.5],
      'line-opacity': 0.85,
    },
  });
  map.addLayer({
    id: 'cbc-areas-outline',
    type: 'line',
    source: AREAS_SOURCE,
    paint: {
      'line-color': ['get', 'strokeColor'],
      'line-width': ['case', HOVER, 4.5, ['get', 'lineWidth']],
    },
  });
}

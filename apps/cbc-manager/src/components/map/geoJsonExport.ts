import { buildCirclePolygon } from '@birdspotter/birding-core/ebird.ts';
import type { GeoJsonGeometry } from '../../services/kmlParser.ts';
import { areasBesideCircle, downloadMapFile, type MapShapes } from './mapFile.ts';
import type { AreaBoundaryItem } from './types.ts';

function feature(name: string, geometry: GeoJsonGeometry) {
  return { type: 'Feature', properties: { name }, geometry };
}

function itemFeature({ code, label, boundary_geojson }: AreaBoundaryItem) {
  return feature(label || code, boundary_geojson);
}

/** @returns a FeatureCollection whose `name` properties this app's GeoJSON import reads back as area codes and names */
export function buildMapGeoJson(shapes: MapShapes): string {
  const { title, circle, places } = shapes;
  const circleFeatures = circle
    ? [
        feature(
          // The import reads a leading number as an area code, so "15-mile circle" would overwrite area 15.
          `Count circle (${circle.radiusMiles * 2}-mile)`,
          buildCirclePolygon(circle.lng, circle.lat, circle.radiusMiles).geometry as GeoJsonGeometry
        ),
        feature('Circle center', { type: 'Point', coordinates: [circle.lng, circle.lat] }),
      ]
    : [];
  const features = [...circleFeatures, ...areasBesideCircle(shapes).map(itemFeature), ...places.map(itemFeature)];
  return JSON.stringify({ type: 'FeatureCollection', name: title, features });
}

export function downloadMapGeoJson(circleCode: string, shapes: MapShapes) {
  downloadMapFile(circleCode, 'geojson', 'application/geo+json', buildMapGeoJson(shapes));
}

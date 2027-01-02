import { buildCirclePolygon } from '@birdspotter/birding-core/ebird.ts';
import type { GeoJsonGeometry } from '../../services/kmlParser.ts';
import { areasBesideCircle, downloadMapFile, type MapCircle, type MapShapes } from './mapFile.ts';
import { areaDisplayName, escapeHtml } from './mapText.ts';
import type { AreaBoundaryItem } from './types.ts';

type Position = readonly number[];

function waypoint(name: string, [lng, lat]: Position): string {
  return `<wpt lat="${lat}" lon="${lng}"><name>${escapeHtml(name)}</name></wpt>`;
}

function track(name: string, positions: readonly Position[]): string {
  const points = positions.map(([lng, lat]) => `<trkpt lat="${lat}" lon="${lng}"/>`).join('');
  return `<trk><name>${escapeHtml(name)}</name><trkseg>${points}</trkseg></trk>`;
}

/** @returns every line that draws the geometry: each ring of a polygon, holes included */
function outlines(geometry: GeoJsonGeometry): Position[][] {
  switch (geometry.type) {
    case 'Point':
      return [];
    case 'LineString':
      return [geometry.coordinates as Position[]];
    case 'Polygon':
      return geometry.coordinates as Position[][];
    case 'MultiPolygon':
      return (geometry.coordinates as Position[][][]).flat();
  }
}

function areaName({ code, label }: AreaBoundaryItem): string {
  return label && label !== code ? label : areaDisplayName(code);
}

function circleTrack({ lat, lng, radiusMiles }: MapCircle): string {
  const [ring] = buildCirclePolygon(lng, lat, radiusMiles).geometry.coordinates;
  return track(`${radiusMiles * 2}-mile circle`, ring);
}

/** GPX has no polygons, so outlines are tracks. The schema wants every waypoint before the first track. */
export function buildMapGpx(shapes: MapShapes): string {
  const { title, circle, places } = shapes;
  const waypoints = [
    ...(circle ? [waypoint('Circle center', [circle.lng, circle.lat])] : []),
    ...places.map((p) => waypoint(p.label ?? p.code, p.boundary_geojson.coordinates as Position)),
  ];
  const tracks = [
    ...(circle ? [circleTrack(circle)] : []),
    ...areasBesideCircle(shapes).flatMap((a) => outlines(a.boundary_geojson).map((line) => track(areaName(a), line))),
  ];
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<gpx version="1.1" creator="CBC Circle Manager" xmlns="http://www.topografix.com/GPX/1/1">' +
    `<metadata><name>${escapeHtml(title)}</name></metadata>${waypoints.join('')}${tracks.join('')}` +
    '</gpx>\n'
  );
}

export function downloadMapGpx(circleCode: string, shapes: MapShapes) {
  downloadMapFile(circleCode, 'gpx', 'application/gpx+xml', buildMapGpx(shapes));
}

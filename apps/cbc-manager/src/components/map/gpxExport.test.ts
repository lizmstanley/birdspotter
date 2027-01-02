import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildMapGpx } from './gpxExport.ts';
import type { MapShapes } from './mapFile.ts';

const EMPTY: MapShapes = { title: 'MNBL — Test & Circle', circle: null, areas: [], places: [] };
const CIRCLE = { lat: 45, lng: -93, radiusMiles: 7.5 };
const RING = [[0, 0], [1, 0], [1, 2], [0, 0]];
const RING_TRACK = '<trkseg><trkpt lat="0" lon="0"/><trkpt lat="0" lon="1"/><trkpt lat="2" lon="1"/><trkpt lat="0" lon="0"/></trkseg>';

function trackNames(gpx: string): string[] {
  return [...gpx.matchAll(/<trk><name>([^<]*)<\/name>/g)].map((m) => m[1]);
}

test('the circle is a closed track and its center a waypoint', () => {
  const gpx = buildMapGpx({ ...EMPTY, circle: CIRCLE });
  assert.match(gpx, /<wpt lat="45" lon="-93"><name>Circle center<\/name><\/wpt>/);
  assert.deepEqual(trackNames(gpx), ['15-mile circle']);
  const points = gpx.match(/<trkpt [^>]*>/g) ?? [];
  assert.equal(points.length, 97);
  assert.equal(points[0], points.at(-1));
});

test('an area is a track with latitude and longitude in the right attributes', () => {
  const gpx = buildMapGpx({
    ...EMPTY,
    areas: [{ code: '2', label: '2 - River & Lake', boundary_geojson: { type: 'Polygon', coordinates: [RING] } }],
  });
  assert.ok(gpx.includes(`<trk><name>2 - River &amp; Lake</name>${RING_TRACK}</trk>`));
});

test('each part and each hole of an area is its own track with the area name', () => {
  const gpx = buildMapGpx({
    ...EMPTY,
    areas: [{ code: '7', boundary_geojson: { type: 'MultiPolygon', coordinates: [[RING, RING], [RING]] } }],
  });
  assert.deepEqual(trackNames(gpx), ['Area 7', 'Area 7', 'Area 7']);
});

test('an area labeled only with its code is named like the map names it', () => {
  const gpx = buildMapGpx({
    ...EMPTY,
    areas: [{ code: '12', label: '12', boundary_geojson: { type: 'LineString', coordinates: RING } }],
  });
  assert.deepEqual(trackNames(gpx), ['Area 12']);
});

test('an imported whole-circle outline is exported only when the circle is not', () => {
  const areas = [{ code: 'Full CBC 15 mile circle', boundary_geojson: { type: 'Polygon' as const, coordinates: [RING] } }];
  assert.deepEqual(trackNames(buildMapGpx({ ...EMPTY, areas, circle: CIRCLE })), ['15-mile circle']);
  assert.deepEqual(trackNames(buildMapGpx({ ...EMPTY, areas })), ['Full CBC 15 mile circle']);
});

test('places are waypoints, and every waypoint comes before the first track', () => {
  const gpx = buildMapGpx({
    ...EMPTY,
    circle: CIRCLE,
    places: [{ code: 'point:Oak Feeder', label: 'Oak Feeder', boundary_geojson: { type: 'Point', coordinates: [-93.2, 44.9] } }],
  });
  assert.match(gpx, /<wpt lat="44.9" lon="-93.2"><name>Oak Feeder<\/name><\/wpt>/);
  assert.ok(gpx.lastIndexOf('<wpt') < gpx.indexOf('<trk>'));
});

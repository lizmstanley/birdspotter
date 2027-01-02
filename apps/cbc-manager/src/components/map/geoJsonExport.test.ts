import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseGeoJsonText } from '../../services/kmlParser.ts';
import { buildMapGeoJson } from './geoJsonExport.ts';
import type { MapShapes } from './mapFile.ts';

const EMPTY: MapShapes = { title: 'MNBL — Test Circle', circle: null, areas: [], places: [] };
const CIRCLE = { lat: 45, lng: -93, radiusMiles: 7.5 };
const SQUARE = { type: 'Polygon' as const, coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]] };

function named(text: string): [string, string][] {
  return JSON.parse(text).features.map((f: { properties: { name: string }; geometry: { type: string } }) => [f.properties.name, f.geometry.type]);
}

test('the circle, its center, areas, and places are named features', () => {
  const text = buildMapGeoJson({
    ...EMPTY,
    circle: CIRCLE,
    areas: [{ code: '3', label: '3 - East', boundary_geojson: SQUARE }],
    places: [{ code: 'point:Oak Feeder', label: 'Oak Feeder', boundary_geojson: { type: 'Point', coordinates: [-93.2, 44.9] } }],
  });
  assert.deepEqual(named(text), [
    ['Count circle (15-mile)', 'Polygon'],
    ['Circle center', 'Point'],
    ['3 - East', 'Polygon'],
    ['Oak Feeder', 'Point'],
  ]);
});

test('exported areas import back with the same codes, names, and outlines', () => {
  const text = buildMapGeoJson({
    ...EMPTY,
    areas: [
      { code: '3', label: '3 - East', boundary_geojson: SQUARE },
      { code: '12', boundary_geojson: SQUARE },
    ],
  });
  assert.deepEqual(
    parseGeoJsonText(text).map((b) => [b.code, b.name, b.geometry]),
    [['3', '3 - East', SQUARE], ['12', '12', SQUARE]]
  );
});

test('the exported circle never imports as an area code', () => {
  const areas = [{ code: '15', label: '15 - West', boundary_geojson: SQUARE }];
  const imported = parseGeoJsonText(buildMapGeoJson({ ...EMPTY, circle: CIRCLE, areas }));
  assert.deepEqual(
    imported.map((b) => [b.code, b.isOuterCircle]),
    [['Count circle (15-mile)', true], ['15', false]]
  );
});

test('an imported whole-circle outline is exported only when the circle is not', () => {
  const areas = [{ code: 'Full CBC 15 mile circle', boundary_geojson: SQUARE }];
  assert.equal(named(buildMapGeoJson({ ...EMPTY, areas, circle: CIRCLE })).some(([name]) => name === 'Full CBC 15 mile circle'), false);
  assert.deepEqual(named(buildMapGeoJson({ ...EMPTY, areas })), [['Full CBC 15 mile circle', 'Polygon']]);
});

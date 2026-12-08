import { test } from 'node:test';
import assert from 'node:assert/strict';
import areaLookupCases from '@lizmstanley/birding-schema/cases/area-lookup.json' with { type: 'json' };
import circleCases from '@lizmstanley/birding-schema/cases/circle.json' with { type: 'json' };
import { findAreaAt, type AreaOutline } from './areaLookup.ts';
import { CBC_CIRCLE_RADIUS_MILES } from './cbcCircle.ts';

const OUTLINES: AreaOutline[] = areaLookupCases.areas.map(({ code, label, boundary }) => ({
  code,
  label,
  boundary_geojson: boundary as AreaOutline['boundary_geojson'],
}));

for (const { id, point, expectedCode } of areaLookupCases.cases) {
  test(`area lookup case ${id} finds ${expectedCode ?? 'no area'}`, () => {
    assert.equal(findAreaAt(OUTLINES, point.lng, point.lat), expectedCode);
  });
}

test('the CBC circle radius is the shared circle radius', () => {
  assert.equal(CBC_CIRCLE_RADIUS_MILES, circleCases.radiusMiles);
});

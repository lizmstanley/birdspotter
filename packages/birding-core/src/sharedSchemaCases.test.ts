import { test } from 'node:test';
import assert from 'node:assert/strict';
import circleCases from '@lizmstanley/birding-schema/cases/circle.json' with { type: 'json' };
import hotspotCases from '@lizmstanley/birding-schema/cases/ebird-hotspot.json' with { type: 'json' };
import observationCases from '@lizmstanley/birding-schema/cases/ebird-observation.json' with { type: 'json' };
import { KM_PER_MILE } from './distanceUnit.ts';
import { buildCirclePolygon, isHotspot, isObservation } from './ebird.ts';

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

function haversineMiles(from: readonly number[], to: readonly number[], earthRadiusKm: number): number {
  const [fromLng, fromLat] = from.map(toRadians);
  const [toLng, toLat] = to.map(toRadians);
  const a =
    Math.sin((toLat - fromLat) / 2) ** 2 + Math.cos(fromLat) * Math.cos(toLat) * Math.sin((toLng - fromLng) / 2) ** 2;
  return (2 * earthRadiusKm * Math.asin(Math.sqrt(a))) / KM_PER_MILE;
}

for (const { id, valid, payload } of hotspotCases.cases) {
  test(`hotspot case ${id} is ${valid ? 'accepted' : 'rejected'}`, () => {
    assert.equal(isHotspot(payload), valid);
  });
}

for (const { id, valid, payload } of observationCases.cases) {
  test(`observation case ${id} is ${valid ? 'accepted' : 'rejected'}`, () => {
    assert.equal(isObservation(payload), valid);
  });
}

test('an observation with an empty locId is rejected', () => {
  const accepted = observationCases.cases.find(({ id }) => id === 'required-fields-only');
  assert.ok(accepted);
  assert.equal(isObservation(accepted.payload), true);
  assert.equal(isObservation({ ...accepted.payload, locId: '' }), false);
});

for (const { id, center } of circleCases.cases) {
  test(`circle case ${id} puts every vertex the shared radius from the center`, () => {
    const { radiusMiles, toleranceMiles, earthRadiusKm, minVertices } = circleCases;
    const [ring] = buildCirclePolygon(center.lng, center.lat, radiusMiles).geometry.coordinates;

    assert.deepEqual(ring.at(-1), ring[0]);
    const vertices = ring.slice(0, -1);
    assert.ok(new Set(vertices.map((vertex) => vertex.join(','))).size >= minVertices);
    for (const vertex of vertices) {
      const miles = haversineMiles([center.lng, center.lat], vertex, earthRadiusKm);
      assert.ok(Math.abs(miles - radiusMiles) <= toleranceMiles, `vertex ${vertex.join(',')} is ${miles} miles out`);
    }
  });
}

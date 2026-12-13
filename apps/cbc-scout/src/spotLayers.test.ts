import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { MicrohabitatSpot } from './microhabitats.ts';
import { spotFeatures } from './spotLayers.ts';

function spot(id: string, microhabitat: string): MicrohabitatSpot {
  return {
    id,
    area: '7',
    name: 'Made-up Seep',
    microhabitat,
    habitatLabel: 'Seep',
    accessLabel: 'Public Park / Trail',
    detail: '',
    accessNote: '',
    weatherNote: '',
    targets: [],
    lng: -93.2,
    lat: 44.8,
  };
}

test("marks each spot with its kind's marker, and a kind it does not know with the plain one", () => {
  const features = spotFeatures([spot('a', 'groundwater_seep'), spot('b', 'frozen_marsh'), spot('c', 'toString')]);

  assert.deepEqual(
    features.features.map((feature) => [feature.properties, feature.geometry.coordinates]),
    [
      [{ id: 'a', marker: 'groundwater_seep' }, [-93.2, 44.8]],
      [{ id: 'b', marker: 'default' }, [-93.2, 44.8]],
      [{ id: 'c', marker: 'default' }, [-93.2, 44.8]],
    ]
  );
});

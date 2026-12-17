import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ScoutTarget } from './types.ts';
import { movedScoutTarget } from './useScouting.ts';

test('moving a coordinate-named target updates its coordinates and name', () => {
  const clicked: ScoutTarget = {
    code: 'SCOUT',
    name: '44.81510, -93.22120',
    lat: 44.8151,
    lng: -93.2212,
    isClickedOnMap: true,
  };
  assert.deepEqual(movedScoutTarget(clicked, 44.9, -93.3), {
    code: 'SCOUT',
    name: '44.90000, -93.30000',
    lat: 44.9,
    lng: -93.3,
    isClickedOnMap: true,
  });
});

test('moving a previewed Audubon target keeps its name and audubonOrigin', () => {
  const audubon: ScoutTarget = {
    code: 'MNBL',
    name: 'Bloomington',
    state: 'MN',
    lat: 44.8151,
    lng: -93.2212,
    audubonUrl: 'https://cbc.audubon.org/en/join/circles/MNBL',
    audubonOrigin: { code: 'MNBL', lat: 44.8151, lng: -93.2212 },
  };
  assert.deepEqual(movedScoutTarget(audubon, 44.85, -93.25), {
    ...audubon,
    lat: 44.85,
    lng: -93.25,
  });
});

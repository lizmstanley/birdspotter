import { test } from 'node:test';
import assert from 'node:assert/strict';
import { habitatRows, popupTargetsText, targetFitNotes } from './habitatRows.ts';
import type { MicrohabitatSpot, MicrohabitatTarget } from './microhabitats.ts';

function spot(name: string, lat: number): MicrohabitatSpot {
  return {
    id: name,
    area: '7',
    name,
    microhabitat: 'groundwater_seep',
    habitatLabel: 'Seep',
    accessLabel: 'Public Park / Trail',
    detail: '',
    accessNote: '',
    weatherNote: '',
    targets: [],
    lng: -93.2,
    lat,
  };
}

function target(species: string, fits: Partial<MicrohabitatTarget> = {}): MicrohabitatTarget {
  return { species, weatherFit: '', effortFit: '', owlWindow: '', tactic: '', ...fits };
}

const SPOTS = [spot('Cedar Seep', 44.9), spot('Alder Bluff', 44.7), spot('Birch Fen', 44.8)];

test('lists the spots nearest first from the location, with distance and compass point', () => {
  const rows = habitatRows(SPOTS, [-93.2, 44.91]);

  assert.deepEqual(
    rows.map((row) => row.item.name),
    ['Cedar Seep', 'Birch Fen', 'Alder Bluff']
  );
  assert.ok(rows.every((row) => row.miles !== null && row.miles > 0));
  assert.equal(rows[2].direction, 'S');
});

test('lists the spots by name with no location, with no distance', () => {
  const rows = habitatRows(SPOTS, null);

  assert.deepEqual(
    rows.map((row) => [row.item.name, row.miles]),
    [
      ['Alder Bluff', null],
      ['Birch Fen', null],
      ['Cedar Seep', null],
    ]
  );
});

test('leaves the spots it was given in their order', () => {
  habitatRows(SPOTS, null);

  assert.deepEqual(
    SPOTS.map((place) => place.name),
    ['Cedar Seep', 'Alder Bluff', 'Birch Fen']
  );
});

test('names up to 3 birds in the popup and counts the rest', () => {
  const four = ['Wren', 'Snipe', 'Thrush', 'Owl'].map((name) => target(name));

  assert.equal(popupTargetsText(four), 'Look for: Wren, Snipe, Thrush, and 1 more');
  assert.equal(popupTargetsText(four.slice(0, 3)), 'Look for: Wren, Snipe, Thrush');
  assert.equal(popupTargetsText(four.slice(0, 1)), 'Look for: Wren');
  assert.equal(popupTargetsText([]), null);
});

test("labels a target's weather fit, effort fit, and owl window, leaving out empty ones", () => {
  const full = target('Owl', { weatherFit: 'mild 1.9x', effortFit: 'owling 3.2x', owlWindow: 'Pre-dawn' });

  assert.deepEqual(targetFitNotes(full), ['Weather: mild 1.9x', 'Effort: owling 3.2x', 'Owl window: Pre-dawn']);
  assert.deepEqual(targetFitNotes(target('Wren', { effortFit: 'general coverage', owlWindow: ' ' })), [
    'Effort: general coverage',
  ]);
});

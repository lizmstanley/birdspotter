import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { EbirdObservation } from '@birdspotter/birding-core/ebird.ts';
import { groupNotableSightings } from './notableSightings.ts';

function report(speciesCode: string, obsDt: string, subId: string): EbirdObservation {
  return {
    speciesCode,
    comName: speciesCode,
    sciName: speciesCode,
    locId: `L-${subId}`,
    locName: `Place ${subId}`,
    obsDt,
    lat: 45,
    lng: -93,
    subId,
  };
}

test('a notable species keeps only its newest report', () => {
  const { notable } = groupNotableSightings(
    [],
    [
      report('snoowl1', '2026-11-20 08:00', 'S1'),
      report('snoowl1', '2026-11-22 07:30', 'S2'),
      report('snoowl1', '2026-11-21 16:00', 'S3'),
      report('gyrfal', '2026-11-19', 'S4'),
    ]
  );
  assert.deepEqual(
    notable.map((s) => s.subId),
    ['S2', 'S4']
  );
});

test('a species with a notable report leaves the recent list', () => {
  const { recent } = groupNotableSightings(
    [report('snoowl1', '2026-11-22 07:30', 'S2'), report('amerob', '2026-11-22 09:00', 'S5')],
    [report('snoowl1', '2026-11-20 08:00', 'S1')]
  );
  assert.deepEqual(
    recent.map((s) => s.speciesCode),
    ['amerob']
  );
});

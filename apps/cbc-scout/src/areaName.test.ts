import { test } from 'node:test';
import assert from 'node:assert/strict';
import { areaName } from './areaName.ts';
import { areaData } from './testing/areaFixtures.ts';

function nameWith(areaCode: string, areaLabel: string | undefined): string {
  return areaName(areaData({ circleName: 'Bloomington', areaCode, areaLabel }));
}

test('a label that only repeats the area number names the area once', () => {
  for (const label of ['17', 'Area 17', 'Area #17', 'area # 17']) {
    assert.equal(nameWith('17', label), 'Bloomington: Area 17', label);
  }
  assert.equal(nameWith('12a', 'Area #12A'), 'Bloomington: Area 12a');
});

test('a label with more than the number follows the area number', () => {
  assert.equal(nameWith('12', 'Richfield'), 'Bloomington: Area 12, Richfield');
  assert.equal(nameWith('12', '12 Richfield'), 'Bloomington: 12 Richfield');
  assert.equal(nameWith('1', 'Area #17'), 'Bloomington: Area 1, Area #17');
});

test('no label gives the area number alone', () => {
  assert.equal(nameWith('17', undefined), 'Bloomington: Area 17');
});

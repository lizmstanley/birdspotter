import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCircleCenter, parseTypedCoordinates } from './circleCenter.ts';

test('a typed center inside the lat and lng ranges is accepted, edges included', () => {
  assert.deepEqual(parseCircleCenter('47.6186', '-91.3564'), { lat: 47.6186, lng: -91.3564 });
  assert.deepEqual(parseCircleCenter('-90', '180'), { lat: -90, lng: 180 });
});

for (const [lat, lng, why] of [
  ['90.1', '-93', 'latitude above 90'],
  ['-90.1', '-93', 'latitude below -90'],
  ['45', '180.5', 'longitude above 180'],
  ['45', '-181', 'longitude below -180'],
  ['', '-93', 'a blank latitude'],
  ['45', 'west', 'a longitude that is not a number'],
]) {
  test(`a typed center with ${why} is rejected`, () => {
    assert.equal(parseCircleCenter(lat, lng), null);
  });
}

for (const text of ['46.79, -92.10', '46.79 -92.10', '46.79,-92.10', '  46.79 ,  -92.10  ', '+46.79, -92.10']) {
  test(`typed coordinates "${text}" read as latitude then longitude`, () => {
    assert.deepEqual(parseTypedCoordinates(text), { kind: 'point', lat: 46.79, lng: -92.1 });
  });
}

test('typed coordinates round to 5 decimals', () => {
  assert.deepEqual(parseTypedCoordinates('46.7912345, -92.1000049'), { kind: 'point', lat: 46.79123, lng: -92.1 });
});

test('typed coordinates on the range edges are accepted', () => {
  assert.deepEqual(parseTypedCoordinates('-90, 180'), { kind: 'point', lat: -90, lng: 180 });
});

for (const text of ['90.1, -92', '-91, -92', '46, 180.5', '46, -181', '-92.10, 46.79']) {
  test(`typed coordinates "${text}" are out of range`, () => {
    assert.deepEqual(parseTypedCoordinates(text), { kind: 'out-of-range' });
  });
}

for (const text of [
  'Route 61, MN',
  'Duluth, MN',
  'MNDU',
  '46.79',
  '46.79, -92.10, 3',
  '46.79N, 92.10W',
  '46.79, -92.10 MN',
  '46.79,,-92.10',
  '',
]) {
  test(`"${text}" is not typed coordinates`, () => {
    assert.deepEqual(parseTypedCoordinates(text), { kind: 'not-coordinates' });
  });
}

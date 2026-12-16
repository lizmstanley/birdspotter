import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ACTIVE_AREA_STORAGE_KEY,
  AREAS_STORAGE_KEY,
  foundCircleFrom,
  NO_SAVED_AREAS,
  readSavedAreas,
  sessionAreaFor,
  withActiveArea,
  withArea,
  withAreaKeepingChoice,
  withCircle,
  withoutArea,
  writeSavedAreas,
  type FoundCircle,
  type SavedEntry,
} from './savedAreas.ts';
import type { AudubonCircleResult } from '@birdspotter/birding-core/audubonCircles.ts';
import { MemoryStorage } from '@birdspotter/birding-core/testing/memoryStorage.ts';
import { areaData, areaPayload } from './testing/areaFixtures.ts';

const AREA_12 = { payload: areaPayload(), data: areaData() };
const AREA_7 = { payload: areaPayload({ areaCode: '7', areaLabel: 'Lake' }), data: areaData({ areaCode: '7', areaLabel: 'Lake' }) };

function payloadOf(entry: SavedEntry): string | null {
  return entry.kind === 'area' ? entry.payload : null;
}

function twoAreas() {
  return withArea(withArea(NO_SAVED_AREAS, AREA_12.payload, AREA_12.data), AREA_7.payload, AREA_7.data);
}

test('a loaded area becomes the active one', () => {
  const saved = twoAreas();
  assert.deepEqual(saved.areas.map((area) => area.key), ['MNMI/12', 'MNMI/7']);
  assert.equal(saved.activeKey, 'MNMI/7');
});

test('loading a saved area again replaces its copy and makes it active', () => {
  const updated = areaData({ circleCode: 'mnmi', leaders: [] });
  const saved = withArea(twoAreas(), 'new-payload', updated);
  assert.deepEqual(saved.areas.map((area) => area.key), ['MNMI/7', 'MNMI/12']);
  assert.equal(payloadOf(saved.areas[1]), 'new-payload');
  assert.equal(saved.activeKey, 'MNMI/12');
});

test('area codes match ignoring case', () => {
  const upper = withArea(NO_SAVED_AREAS, 'upper', areaData({ areaCode: '12A' }));
  const saved = withArea(upper, 'lower', areaData({ areaCode: '12a' }));
  assert.deepEqual(saved.areas.map(payloadOf), ['lower']);
});

test('removing the active area makes the latest remaining one active', () => {
  const saved = withoutArea(withArea(twoAreas(), AREA_12.payload, AREA_12.data), 'MNMI/12');
  assert.deepEqual(saved.areas.map((area) => area.key), ['MNMI/7']);
  assert.equal(saved.activeKey, 'MNMI/7');
});

test('removing the last area leaves none active', () => {
  const saved = withoutArea(withoutArea(twoAreas(), 'MNMI/7'), 'MNMI/12');
  assert.deepEqual(saved, NO_SAVED_AREAS);
});

test('removing another area keeps the active one', () => {
  assert.equal(withoutArea(twoAreas(), 'MNMI/12').activeKey, 'MNMI/7');
});

test('picking an unknown area changes nothing', () => {
  const saved = twoAreas();
  assert.equal(withActiveArea(saved, 'OTHER/1'), saved);
  assert.equal(withActiveArea(saved, 'MNMI/12').activeKey, 'MNMI/12');
});

test('saved areas and the active one come back from storage', () => {
  const storage = new MemoryStorage();
  assert.equal(writeSavedAreas(storage, withActiveArea(twoAreas(), 'MNMI/12')), true);
  const { saved, unreadableCount } = readSavedAreas(storage);
  assert.deepEqual(saved.areas.map((area) => area.kind === 'area' && area.data.areaLabel), ['12 - Richfield', 'Lake']);
  assert.equal(saved.activeKey, 'MNMI/12');
  assert.equal(unreadableCount, 0);
});

// Encoded by the version 1 encoder from `areaData()`, before links carried a note.
const VERSION_1_PAYLOAD =
  'RY7RCoMgFIZfJc61Dm05qKvdDlbEbsMLV2ckuJKSMYjefUe7GIL_z-f51A0-UEkGPVRQN_UNGEyx2mlC42dn16yZlzASn6HqeHnOlRCCFUUZUzMwNC5zOn-mkvHsYfvxZdENBAPBltKT3EX9TFbSU8q0x3U0_gdH1ZqecCRv6V-tCdkdzYDLcSdcZM6VUlzQNCEk5E244te8vcNTwDXArvcf';

test('an area saved from a version 1 link still reads, with no note', () => {
  const storage = new MemoryStorage();
  storage.setItem(AREAS_STORAGE_KEY, JSON.stringify([VERSION_1_PAYLOAD]));
  const { saved, unreadableCount } = readSavedAreas(storage);
  assert.equal(unreadableCount, 0);
  assert.deepEqual(saved.areas[0], { kind: 'area', key: 'MNMI/12', payload: VERSION_1_PAYLOAD, data: areaData() });
});

test('unreadable stored areas are dropped and counted', () => {
  const storage = new MemoryStorage();
  storage.setItem(AREAS_STORAGE_KEY, JSON.stringify([AREA_12.payload, 'damaged', 42]));
  storage.setItem(ACTIVE_AREA_STORAGE_KEY, 'MNMI/99');
  const { saved, unreadableCount } = readSavedAreas(storage);
  assert.deepEqual(saved.areas.map((area) => area.key), ['MNMI/12']);
  assert.equal(saved.activeKey, 'MNMI/12');
  assert.equal(unreadableCount, 2);
});

test('a stored list that is not JSON counts as one unreadable entry', () => {
  const storage = new MemoryStorage();
  storage.setItem(AREAS_STORAGE_KEY, '{oops');
  assert.deepEqual(readSavedAreas(storage), { saved: NO_SAVED_AREAS, unreadableCount: 1, legacyCircleCount: 0 });
});

test('writing reports a blocked browser', () => {
  const storage = new MemoryStorage();
  storage.isBlocked = true;
  assert.equal(writeSavedAreas(storage, twoAreas()), false);
});

test('writing with no active area clears the stored active key', () => {
  const storage = new MemoryStorage();
  storage.setItem(ACTIVE_AREA_STORAGE_KEY, 'MNMI/12');
  writeSavedAreas(storage, NO_SAVED_AREAS);
  assert.equal(storage.getItem(ACTIVE_AREA_STORAGE_KEY), null);
  assert.equal(storage.getItem(AREAS_STORAGE_KEY), '[]');
});

const CIRCLE: FoundCircle = {
  code: 'MNMI',
  name: 'Minneapolis North',
  center: [-93.25, 44.95],
  countDate: '2026-12-19',
};

test('a found circle is saved under its code and made active', () => {
  const saved = withCircle(withArea(NO_SAVED_AREAS, 'other', areaData({ circleCode: 'MNSP' })), CIRCLE);
  assert.deepEqual(saved.areas.map((entry) => entry.key), ['MNSP/12', 'MNMI']);
  assert.equal(saved.activeKey, 'MNMI');
});

test('an area link for a saved circle takes that circle place and keeps other circles', () => {
  const twoCircles = withCircle(withCircle(NO_SAVED_AREAS, { ...CIRCLE, code: 'MNSP' }), CIRCLE);
  const saved = withArea(twoCircles, AREA_12.payload, AREA_12.data);
  assert.deepEqual(saved.areas.map((entry) => entry.key), ['MNSP', 'MNMI/12']);
  assert.equal(saved.activeKey, 'MNMI/12');
});

test('finding a circle that already has a saved area makes its latest area active instead', () => {
  const saved = withCircle(withActiveArea(twoAreas(), 'MNMI/12'), CIRCLE);
  assert.deepEqual(saved.areas.map((entry) => entry.key), ['MNMI/12', 'MNMI/7']);
  assert.equal(saved.activeKey, 'MNMI/7');
});

test('a circle with no area starts a count with the circle code and no area code', () => {
  const [circleEntry] = withCircle(NO_SAVED_AREAS, CIRCLE).areas;
  const [areaEntry] = withArea(NO_SAVED_AREAS, AREA_12.payload, AREA_12.data).areas;
  assert.deepEqual(sessionAreaFor(circleEntry), { name: 'Minneapolis North', code: null, circleCode: 'MNMI' });
  assert.deepEqual(sessionAreaFor(areaEntry), {
    name: 'Minneapolis North: 12 - Richfield',
    code: '12',
    circleCode: 'MNMI',
  });
});

test('saved areas and circles come back from storage in load order', () => {
  const storage = new MemoryStorage();
  const other = areaData({ circleCode: 'MNSP' });
  writeSavedAreas(storage, withCircle(withArea(NO_SAVED_AREAS, areaPayload({ circleCode: 'MNSP' }), other), CIRCLE));
  const { saved, unreadableCount } = readSavedAreas(storage);
  assert.equal(unreadableCount, 0);
  assert.deepEqual(saved.areas.map((entry) => entry.key), ['MNSP/12', 'MNMI']);
  assert.deepEqual(saved.areas[1], { kind: 'circle', key: 'MNMI', circle: CIRCLE });
  assert.equal(saved.activeKey, 'MNMI');
});

test('a circle stored with compiler fields loads without them, and the next save leaves them out', () => {
  const storage = new MemoryStorage();
  const old = { ...CIRCLE, compilerName: 'Sam Compiler', compilerEmail: 'sam@example.test' };
  storage.setItem(AREAS_STORAGE_KEY, JSON.stringify([{ circle: old }]));

  const { saved, unreadableCount } = readSavedAreas(storage);
  writeSavedAreas(storage, saved);

  assert.equal(unreadableCount, 0);
  assert.deepEqual(saved.areas[0], { kind: 'circle', key: 'MNMI', circle: CIRCLE });
  assert.ok(!storage.getItem(AREAS_STORAGE_KEY)?.includes('sam@example.test'));
});

test('a stored circle with a missing or malformed field is dropped and counted', () => {
  const storage = new MemoryStorage();
  const broken = [
    { circle: { ...CIRCLE, code: 'not a code' } },
    { circle: { ...CIRCLE, center: [-93.25, 95] } },
    { circle: { ...CIRCLE, name: ' ' } },
    { circle: { ...CIRCLE, countDate: 20261219 } },
    { circle: { ...CIRCLE, countDate: undefined } },
    { other: CIRCLE },
  ];
  storage.setItem(AREAS_STORAGE_KEY, JSON.stringify([...broken, { circle: CIRCLE }]));
  const { saved, unreadableCount } = readSavedAreas(storage);
  assert.deepEqual(saved.areas.map((entry) => entry.key), ['MNMI']);
  assert.equal(unreadableCount, broken.length);
});

const RESULT: AudubonCircleResult = {
  code: 'MNMI',
  name: 'Minneapolis North',
  state: 'US-MN',
  lat: 44.95,
  lng: -93.25,
  source: 'audubon',
  joinUrl: 'https://cbc.audubon.org/en/join',
  countDate: ' ',
};

test('an Audubon result the store would refuse is not a found circle', () => {
  assert.equal(foundCircleFrom({ ...RESULT, code: 'MN-MI' }), null);
  assert.equal(foundCircleFrom({ ...RESULT, lat: 95 }), null);
});

test('an Audubon result becomes a found circle with missing fields as null', () => {
  const circle = foundCircleFrom(RESULT);
  assert.deepEqual(circle, {
    code: 'MNMI',
    name: 'Minneapolis North',
    center: [-93.25, 44.95],
    countDate: null,
  });
});

test('an area saved while another is chosen keeps that choice', () => {
  const saved = withAreaKeepingChoice(withActiveArea(twoAreas(), 'MNMI/12'), areaPayload({ areaCode: '9' }), areaData({ areaCode: '9' }));
  assert.deepEqual(saved.areas.map((entry) => entry.key), ['MNMI/12', 'MNMI/7', 'MNMI/9']);
  assert.equal(saved.activeKey, 'MNMI/12');
});

test('an area saved in place of the chosen found circle takes that choice', () => {
  const chosen = withCircle(withCircle(NO_SAVED_AREAS, CIRCLE), { ...CIRCLE, code: 'MNSP' });
  const saved = withAreaKeepingChoice(withActiveArea(chosen, 'MNMI'), AREA_12.payload, AREA_12.data);
  assert.deepEqual(saved.areas.map((entry) => entry.key), ['MNSP', 'MNMI/12']);
  assert.equal(saved.activeKey, 'MNMI/12');
});

test('an area saved with nothing chosen becomes active', () => {
  assert.equal(withAreaKeepingChoice(NO_SAVED_AREAS, AREA_12.payload, AREA_12.data).activeKey, 'MNMI/12');
});

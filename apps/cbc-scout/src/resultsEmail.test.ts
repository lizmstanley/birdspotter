import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resultsEmailFor, resultsMailto } from './resultsEmail.ts';
import { NO_SAVED_AREAS, withArea, withCircle, type FoundCircle } from './savedAreas.ts';
import { areaData } from './testing/areaFixtures.ts';

const WITH_EMAIL = areaData({ resultsEmail: 'results@example.test' });
const SESSION = { circleCode: 'MNMI', areaCode: '12' };
const CIRCLE_SESSION = { circleCode: 'MNMI', areaCode: null };
const CIRCLE: FoundCircle = {
  code: 'MNMI',
  name: 'Minneapolis North',
  center: [-93.25, 44.95],
  compilerName: 'Pat Example',
  compilerEmail: 'compiler@example.test',
  countDate: null,
};

function savedAreas(...areas: ReturnType<typeof areaData>[]) {
  return areas.reduce((saved, data) => withArea(saved, 'payload', data), NO_SAVED_AREAS).areas;
}

test('the count area results email is the address, and the subject names the circle and area', () => {
  const other = areaData({ areaCode: '7', resultsEmail: 'other@example.test' });
  assert.deepEqual(resultsEmailFor(SESSION, savedAreas(other, WITH_EMAIL)), {
    address: 'results@example.test',
    subject: 'CBC party effort: Minneapolis North: 12 - Richfield',
  });
});

test('the count area is found ignoring case', () => {
  assert.equal(resultsEmailFor({ circleCode: 'mnmi', areaCode: '12' }, savedAreas(WITH_EMAIL))?.address, 'results@example.test');
});

test('no results email when the count had no circle, its area is gone, or the link carried none', () => {
  assert.equal(resultsEmailFor({ circleCode: null, areaCode: null }, savedAreas(WITH_EMAIL)), null);
  assert.equal(resultsEmailFor({ circleCode: 'MNMI', areaCode: '13' }, savedAreas(WITH_EMAIL)), null);
  assert.equal(resultsEmailFor(SESSION, savedAreas(areaData())), null);
});

test('an address that is not plain gets no email', () => {
  const tampered = areaData({ resultsEmail: 'results@example.test?bcc=x@example.test' });
  assert.equal(resultsEmailFor(SESSION, savedAreas(tampered)), null);
});

test('a count on a circle with no area goes to the circle compiler email, and the subject names the circle', () => {
  const saved = withCircle(withArea(NO_SAVED_AREAS, 'payload', areaData({ circleCode: 'MNSP' })), CIRCLE).areas;
  assert.deepEqual(resultsEmailFor({ circleCode: 'mnmi', areaCode: null }, saved), {
    address: 'compiler@example.test',
    subject: 'CBC party effort: Minneapolis North',
  });
});

test('a count on a circle gets no email when the circle lists none, lists one that is not plain, or is gone', () => {
  const noEmail = withCircle(NO_SAVED_AREAS, { ...CIRCLE, compilerEmail: null }).areas;
  const notPlain = withCircle(NO_SAVED_AREAS, { ...CIRCLE, compilerEmail: 'a@example.test, b@example.test' }).areas;
  assert.equal(resultsEmailFor(CIRCLE_SESSION, noEmail), null);
  assert.equal(resultsEmailFor(CIRCLE_SESSION, notPlain), null);
  assert.equal(resultsEmailFor(CIRCLE_SESSION, savedAreas(WITH_EMAIL)), null);
});

test('a count with an area never falls back to the circle compiler email', () => {
  assert.equal(resultsEmailFor(SESSION, withCircle(NO_SAVED_AREAS, CIRCLE).areas), null);
});

test('the mailto link carries the subject and the body with CRLF line breaks', () => {
  const href = resultsMailto({ address: 'results@example.test', subject: 'CBC party effort: Area 12 & 13' }, 'Line 1\nCBC1.abc?=&');
  const url = new URL(href);
  assert.equal(url.protocol, 'mailto:');
  assert.equal(url.pathname, 'results@example.test');
  assert.equal(url.searchParams.get('subject'), 'CBC party effort: Area 12 & 13');
  assert.equal(url.searchParams.get('body'), 'Line 1\r\nCBC1.abc?=&');
});

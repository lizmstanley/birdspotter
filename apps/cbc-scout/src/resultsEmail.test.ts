import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resultsEmailFor, resultsMailto } from './resultsEmail.ts';
import { NO_SAVED_AREAS, withArea } from './savedAreas.ts';
import { areaData } from './testing/areaFixtures.ts';

const WITH_EMAIL = areaData({ resultsEmail: 'results@example.test' });
const SESSION = { circleCode: 'MNMI', areaCode: '12' };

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

test('no email when the count had no area, its area is gone, or the link carried no results or leader email', () => {
  assert.equal(resultsEmailFor({ circleCode: null, areaCode: null }, savedAreas(WITH_EMAIL)), null);
  assert.equal(resultsEmailFor({ circleCode: 'MNMI', areaCode: '13' }, savedAreas(WITH_EMAIL)), null);
  assert.equal(resultsEmailFor(SESSION, savedAreas(areaData({ leaders: [{ name: 'Pat Leader' }] }))), null);
});

test('the results email wins over the area leader email', () => {
  assert.equal(resultsEmailFor(SESSION, savedAreas(WITH_EMAIL))?.address, 'results@example.test');
});

test('a link with no results email goes to the first area leader with a plain email', () => {
  const leaders = [
    { name: 'No Email' },
    { name: 'Two People', email: 'a@example.test, b@example.test' },
    { name: 'Lee Leader', email: ' lee@example.test ' },
    { name: 'Pat Leader', email: 'pat@example.test' },
  ];
  assert.deepEqual(resultsEmailFor(SESSION, savedAreas(areaData({ leaders }))), {
    address: 'lee@example.test',
    subject: 'CBC party effort: Minneapolis North: 12 - Richfield',
  });
});

test('a results email that is not plain falls back to the leader email', () => {
  const tampered = areaData({ resultsEmail: 'results@example.test?bcc=x@example.test' });
  assert.equal(resultsEmailFor(SESSION, savedAreas(tampered))?.address, 'pat@example.test');
  assert.equal(resultsEmailFor(SESSION, savedAreas({ ...tampered, leaders: [] })), null);
});

test('the mailto link carries the subject and the body with CRLF line breaks', () => {
  const href = resultsMailto({ address: 'results@example.test', subject: 'CBC party effort: Area 12 & 13' }, 'Line 1\nCBC1.abc?=&');
  const url = new URL(href);
  assert.equal(url.protocol, 'mailto:');
  assert.equal(url.pathname, 'results@example.test');
  assert.equal(url.searchParams.get('subject'), 'CBC party effort: Area 12 & 13');
  assert.equal(url.searchParams.get('body'), 'Line 1\r\nCBC1.abc?=&');
});

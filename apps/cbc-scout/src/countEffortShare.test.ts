import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startSession, withParticipants } from './countSession.ts';
import { effortFormUrl, effortShareFor } from './countEffortShare.ts';
import { NO_SAVED_AREAS, withArea } from './savedAreas.ts';
import { areaData } from './testing/areaFixtures.ts';
import { MINUTE_MS, START_TIME } from './testing/routeFixtures.ts';

process.env.TZ = 'America/Chicago';

const SESSION = { circleCode: 'MNMI', areaCode: '12' };
const FORM_URL = 'https://forms.example.test/f?area={area}&hours=%7Bhours%7D';

function savedAreas(...areas: ReturnType<typeof areaData>[]) {
  return areas.reduce((saved, data) => withArea(saved, 'payload', data), NO_SAVED_AREAS).areas;
}

test('the count area link picks the form or no share', () => {
  const form = { kind: 'form', url: FORM_URL } as const;
  assert.deepEqual(effortShareFor(SESSION, savedAreas(areaData({ effortShare: form }))), form);
  assert.deepEqual(effortShareFor(SESSION, savedAreas(areaData({ effortShare: { kind: 'none' } }))), { kind: 'none' });
});

test('a link with no choice shares by email to its results email', () => {
  const share = effortShareFor(SESSION, savedAreas(areaData({ resultsEmail: 'results@example.test' })));
  assert.equal(share.kind === 'email' && share.email.address, 'results@example.test');
});

test('a link with no choice and no results email shares through the share sheet', () => {
  assert.deepEqual(effortShareFor(SESSION, savedAreas(areaData())), { kind: 'sheet' });
});

test('a count with no area shares through the share sheet, even when an area of the circle has a form or email', () => {
  const areas = savedAreas(
    areaData({ effortShare: { kind: 'form', url: FORM_URL } }),
    areaData({ areaCode: '7', resultsEmail: 'results@example.test' })
  );
  assert.deepEqual(effortShareFor({ circleCode: 'MNMI', areaCode: null }, areas), { kind: 'sheet' });
  assert.deepEqual(effortShareFor({ circleCode: null, areaCode: null }, areas), { kind: 'sheet' });
});

test('the form address gets the count, with local date and 24-hour times, miles, and each value encoded', () => {
  const started = startSession(START_TIME, { name: 'Minneapolis North: 12 - Richfield', code: '12 A&B', circleCode: 'MNMI' });
  const session = { ...withParticipants(started, 3), stopTime: START_TIME + 570 * MINUTE_MS };
  const totals = { totalHours: 9.5, footHours: 4.125, carHours: 5.375, footMiles: 3.2, carMiles: 41.856, gapMiles: 0 };
  const url =
    'https://forms.example.test/f?a={area}&d={date}&s={start}&e={end}&h={hours}&m={miles}&p={participants}' +
    '&fh={foot_hours}&fm={foot_miles}&ch={car_hours}&cm={car_miles}';
  assert.equal(
    effortFormUrl(url, session, totals),
    'https://forms.example.test/f?a=12%20A%26B&d=2026-12-19&s=07%3A00&e=16%3A30&h=9.50&m=45.06&p=3' +
      '&fh=4.13&fm=3.20&ch=5.38&cm=41.86'
  );
});

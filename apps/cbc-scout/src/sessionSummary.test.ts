import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readPastedParty } from '@birdspotter/cbc-manager/services/pastedParty.ts';
import { startSession, withParticipants } from './countSession.ts';
import { sessionSummaryText } from './sessionSummary.ts';
import { MINUTE_MS, START_TIME } from './testing/routeFixtures.ts';

process.env.TZ = 'America/Chicago';

const TOTALS = { totalHours: 9.5, footHours: 4.125, carHours: 5.375, footMiles: 3.2, carMiles: 41.856, gapMiles: 1.004 };

const STOP_TIME = START_TIME + 570 * MINUTE_MS;

function areaSession() {
  const started = startSession(START_TIME, { name: 'Bloomington: Area 12, Richfield', code: '12', circleCode: 'MNBL' });
  return { ...withParticipants(started, 3), stopTime: STOP_TIME };
}

test('writes the count sheet fields in the sheet order, with the area and a gap note, and nothing else', () => {
  const text = sessionSummaryText(areaSession(), TOTALS, 'mi');
  assert.equal(
    text.replaceAll(' ', ' '),
    [
      'Christmas Bird Count party effort',
      'Area #: 12',
      'Bloomington: Area 12, Richfield',
      'Sat, Dec 19, 2026, 7:00 AM to 4:30 PM',
      'Participants: 3',
      'Parties: 1',
      'Hours by vehicle: 5.38',
      'Hours by foot: 4.13',
      'Miles by vehicle: 41.86',
      'Miles by foot: 3.20',
      '1.00 of these miles are straight lines across gaps in the route.',
    ].join('\n')
  );
});

test('the circle manager reads the totals back from the text', () => {
  const read = readPastedParty(sessionSummaryText(areaSession(), TOTALS, 'mi'), ['12'], [2026]);
  assert.deepEqual(read, {
    status: 'read',
    party: {
      area: '12',
      areaName: 'Bloomington: Area 12, Richfield',
      startTime: START_TIME,
      stopTime: STOP_TIME,
      participants: 3,
      carHours: 5.38,
      footHours: 4.13,
      feederHours: 0,
      carMiles: 41.86,
      footMiles: 3.2,
    },
    areaCode: '12',
    season: 2026,
  });
});

test('the circle manager reads kilometers back as miles', () => {
  const read = readPastedParty(sessionSummaryText(areaSession(), TOTALS, 'km'), ['12'], [2026]);
  assert.ok(read.status === 'read');
  assert.deepEqual([read.party.carMiles, read.party.footMiles], [41.86, 3.2]);
});

test('leaves out the area lines with no area and the gap note with no gaps', () => {
  const session = { ...startSession(START_TIME, null), stopTime: START_TIME + MINUTE_MS };
  const text = sessionSummaryText(session, { ...TOTALS, gapMiles: 0 }, 'mi');
  assert.doesNotMatch(text, /Area #|Bloomington|gaps/);
  assert.match(text, /^Participants: 1$/m);
});

test('in kilometers, names the unit on each distance line', () => {
  const session = { ...startSession(START_TIME, null), stopTime: START_TIME + MINUTE_MS };
  const text = sessionSummaryText(session, TOTALS, 'km');
  assert.match(text, /^Km by vehicle: 67\.36$/m);
  assert.match(text, /^Km by foot: 5\.15$/m);
  assert.match(text, /^1\.62 of these kilometers are straight lines across gaps in the route\.$/m);
  assert.doesNotMatch(text, /Miles|miles/);
});

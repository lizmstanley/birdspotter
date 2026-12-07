import { test } from 'node:test';
import assert from 'node:assert/strict';
import { partyFromPaste, readPastedParty, type PastedParty } from './pastedParty.ts';

process.env.TZ = 'America/Chicago';

const START_TIME = new Date(2026, 11, 19, 7, 0).getTime();
const STOP_TIME = new Date(2026, 11, 19, 16, 30).getTime();

const LINES = [
  'Christmas Bird Count party effort',
  'Area #: 12a',
  'Bloomington: Area 12, Richfield',
  'Sat, Dec 19, 2026, 7:00 AM to 4:30 PM',
  'Participants: 3',
  'Parties: 1',
  'Hours by vehicle: 5.38',
  'Hours by foot: 4.13',
  'Miles by vehicle: 41.86',
  'Miles by foot: 3.20',
  '1.00 of these miles are straight lines across gaps in the route.',
];
const MESSAGE = LINES.join('\n');

const PARTY: PastedParty = {
  area: '12a',
  areaName: 'Bloomington: Area 12, Richfield',
  startTime: START_TIME,
  stopTime: STOP_TIME,
  participants: 3,
  carHours: 5.38,
  footHours: 4.13,
  feederHours: 0,
  carMiles: 41.86,
  footMiles: 3.2,
};

const AREAS = ['1', '12A'];
const SEASONS = [2026, 2025];

function read(text: string, seasons: readonly number[] = SEASONS) {
  return readPastedParty(text, AREAS, seasons);
}

function withLine(label: string, line: string | null): string {
  const kept = LINES.filter((l) => !l.startsWith(label));
  return (line === null ? kept : [...kept, line]).join('\n');
}

function failure(text: string): string | null {
  const result = read(text);
  return result.status === 'failed' ? result.message : null;
}

test('a pasted message gives its party, the circle spelling of its area, and the season of its date', () => {
  assert.deepEqual(read(MESSAGE), { status: 'read', party: PARTY, areaCode: '12A', season: 2026 });
});

test('a message from an older CBC Scout reads from its lines and ignores the party code', () => {
  const older = [...LINES.slice(0, 8), 'Hours feeder watching: 1.50', ...LINES.slice(8), 'Party code: eJyrVkosLcnPS8_Z'];
  assert.deepEqual(read(older.join('\n')), {
    status: 'read',
    party: { ...PARTY, feederHours: 1.5 },
    areaCode: '12A',
    season: 2026,
  });
});

test('an area left as the older CBC Scout placeholder reads with no area picked', () => {
  const result = read(withLine('Area #', 'Area #: [fill in before sharing]'));
  assert.ok(result.status === 'read');
  assert.equal(result.areaCode, null);
});

test('kilometers are stored as miles, to the hundredth', () => {
  const text = MESSAGE.replace('Miles by vehicle: 41.86', 'Km by vehicle: 67.36').replace(
    'Miles by foot: 3.20',
    'Km by foot: 5.15'
  );
  const result = read(text);
  assert.ok(result.status === 'read');
  assert.equal(result.party.carMiles, 41.86);
  assert.equal(result.party.footMiles, 3.2);
});

test('lines a mail app adds and the > of a quoted reply are read past', () => {
  const quoted = LINES.map((line) => `> ${line}`).join('\n');
  const result = read(`Got it, thanks\n\n${quoted}\n\nSent from my phone`);
  assert.deepEqual(result, { status: 'read', party: PARTY, areaCode: '12A', season: 2026 });
});

test('a reply quoting the same message reads as one party', () => {
  const text = `${MESSAGE}\n\n${LINES.map((line) => `> ${line}`).join('\n')}`;
  assert.equal(read(text).status, 'read');
});

test('two messages with different values are refused, naming the line', () => {
  assert.equal(
    failure(`${MESSAGE}\n${MESSAGE.replace('Participants: 3', 'Participants: 2')}`),
    'The message has more than one "Participants" line. Paste one message at a time.'
  );
});

test('a distance in both miles and km is refused', () => {
  assert.equal(
    failure(`${MESSAGE}\nKm by foot: 5.15`),
    'The message has more than one "Miles or Km by foot" line. Paste one message at a time.'
  );
});

test('each missing required line is named', () => {
  for (const label of ['Participants', 'Hours by vehicle', 'Hours by foot']) {
    assert.equal(
      failure(withLine(label, null)),
      `The message has no "${label}" line. Paste the whole message from CBC Scout.`,
      label
    );
  }
  assert.equal(
    failure(withLine('Miles by foot', null)),
    'The message has no "Miles by foot" line. Paste the whole message from CBC Scout.'
  );
  assert.equal(
    failure(withLine('Sat,', null)),
    'The message has no date and time line, such as "Sat, Dec 19, 2026, 7:00 AM to 4:30 PM".'
  );
});

test('a blank value reads as a missing line', () => {
  assert.equal(
    failure(withLine('Hours by foot', 'Hours by foot:')),
    'The message has no "Hours by foot" line. Paste the whole message from CBC Scout.'
  );
});

test('numbers the party form refuses are refused, naming the line', () => {
  const cases: readonly (readonly [string, string, string])[] = [
    ['Participants', 'Participants: 0', '"Participants" must be a whole number, 1 or more.'],
    ['Participants', 'Participants: 2.5', '"Participants" must be a whole number, 1 or more.'],
    ['Hours by vehicle', 'Hours by vehicle: -1', '"Hours by vehicle" must be a number from 0 to 99999.99.'],
    ['Hours by foot', 'Hours by foot: lots', '"Hours by foot" must be a number from 0 to 99999.99.'],
    ['Miles by vehicle', 'Miles by vehicle: 100000', '"Miles by vehicle" must be a number from 0 to 99999.99.'],
    ['Parties', 'Parties: 2', '"Parties" must be 1. Add each party from its own message.'],
  ];
  for (const [label, line, message] of cases) assert.equal(failure(withLine(label, line)), message, line);
});

test('a date line with an impossible date or time is refused', () => {
  const unreadable = 'The date and time line does not read as a date and times, such as "Sat, Dec 19, 2026, 7:00 AM to 4:30 PM".';
  assert.equal(failure(withLine('Sat,', 'Sat, Feb 30, 2026, 7:00 AM to 4:30 PM')), unreadable);
  assert.equal(failure(withLine('Sat,', 'Sat, Dec 19, 2026, 13:00 AM to 4:30 PM')), unreadable);
  assert.equal(failure(withLine('Sat,', 'Sat, Dec 19, 2026, 7:75 AM to 4:30 PM')), unreadable);
  assert.equal(
    failure(withLine('Sat,', 'Sat, Dec 19, 2026, 4:30 PM to 7:00 AM')),
    'The date and time line has the stop time before the start time.'
  );
});

test('a double-spaced message still names the circle and area it was sent for', () => {
  assert.deepEqual(read(LINES.join('\n\n')), { status: 'read', party: PARTY, areaCode: '12A', season: 2026 });
});

test('noon and midnight read on the 12-hour clock', () => {
  const result = read(withLine('Sat,', 'Sat, Dec 19, 2026, 12:05 AM to 12:10 PM'));
  assert.ok(result.status === 'read');
  assert.equal(result.party.startTime, new Date(2026, 11, 19, 0, 5).getTime());
  assert.equal(result.party.stopTime, new Date(2026, 11, 19, 12, 10).getTime());
});

test('a message with no area leaves the area to the compiler', () => {
  const text = LINES.filter((line) => !line.startsWith('Area #') && !line.startsWith('Bloomington')).join('\n');
  const result = read(text);
  assert.ok(result.status === 'read');
  assert.deepEqual([result.party.area, result.party.areaName, result.areaCode], [null, null, null]);
});

test('an area the circle does not have is left to the compiler', () => {
  const result = read(withLine('Area #', 'Area #: 99'));
  assert.equal(result.status === 'read' && result.areaCode, null);
});

test('a date in a season the circle does not have leaves the season to the compiler', () => {
  const result = read(MESSAGE, [2025]);
  assert.equal(result.status === 'read' && result.season, null);
});

test('a date outside every count window leaves the season to the compiler', () => {
  const result = read(withLine('Sat,', 'Fri, Nov 20, 2026, 9:00 AM to 10:00 AM'));
  assert.equal(result.status === 'read' && result.season, null);
});

test('a party row takes every value from the message, the new ID, and the chosen area', () => {
  assert.deepEqual(partyFromPaste({ ...PARTY, feederHours: 1.5 }, 'party-1', '1'), {
    party_id: 'party-1',
    area_code: '1',
    start_time: START_TIME,
    stop_time: STOP_TIME,
    participants: 3,
    car_hours: 5.38,
    foot_hours: 4.13,
    feeder_hours: 1.5,
    car_miles: 41.86,
    foot_miles: 3.2,
  });
});

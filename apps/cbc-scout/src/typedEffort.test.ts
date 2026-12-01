import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KM_PER_MILE } from '@birdspotter/birding-core/distanceUnit.ts';
import { blankEffortFields, dateFieldValue, readTypedEffort, type TypedEffortFields } from './typedEffort.ts';

process.env.TZ = 'America/Chicago';

const FILLED: TypedEffortFields = {
  ...blankEffortFields('2026-12-19'),
  startTime: '07:00',
  stopTime: '16:30',
  participants: '3',
  carHours: '5.25',
  footHours: '4',
  carDistance: '41.86',
  footDistance: '.5',
};

function problemFor(changes: Partial<TypedEffortFields>): string | null {
  const read = readTypedEffort({ ...FILLED, ...changes }, 'mi');
  return read.status === 'invalid' ? read.problem : null;
}

test('reads the typed effort in local time, with distances in miles', () => {
  assert.deepEqual(readTypedEffort(FILLED, 'mi'), {
    status: 'read',
    effort: {
      startTime: Date.UTC(2026, 11, 19, 13, 0),
      stopTime: Date.UTC(2026, 11, 19, 22, 30),
      participants: 3,
      totals: { carHours: 5.25, footHours: 4, carMiles: 41.86, footMiles: 0.5 },
    },
  });
});

test('turns kilometers into miles', () => {
  const km = readTypedEffort({ ...FILLED, carDistance: '10', footDistance: '' }, 'km');
  assert.ok(km.status === 'read');
  assert.equal(km.effort.totals.carMiles, 10 / KM_PER_MILE);
  assert.equal(km.effort.totals.footMiles, 0);
});

test('takes blank hours and distances as 0', () => {
  const read = readTypedEffort({ ...FILLED, carHours: '', footHours: ' ', carDistance: '', footDistance: '' }, 'mi');
  assert.ok(read.status === 'read');
  assert.deepEqual(read.effort.totals, { carHours: 0, footHours: 0, carMiles: 0, footMiles: 0 });
});

test('takes a stop time equal to the start time', () => {
  assert.equal(problemFor({ stopTime: '07:00' }), null);
});

test('refuses a missing or impossible date or time', () => {
  for (const changes of [{ date: '' }, { startTime: '' }, { stopTime: '' }, { date: '2026-02-30' }, { stopTime: '25:00' }]) {
    assert.equal(problemFor(changes), 'Enter the date and the start and stop times.', JSON.stringify(changes));
  }
});

test('refuses a stop time before the start time', () => {
  assert.equal(problemFor({ stopTime: '06:59' }), 'The stop time is before the start time.');
});

test('refuses participants that are not a whole number of 1 or more', () => {
  for (const participants of ['', '0', '1.5', '-2', 'two', '1e3', '2147483648']) {
    assert.equal(problemFor({ participants }), 'Participants must be a whole number, 1 or more.', participants);
  }
});

test('refuses an amount that is not a number from 0 to 99999.99 with at most two decimals', () => {
  const problem = 'Hours and distances must be numbers from 0 to 99999.99, with at most two decimals.';
  for (const amount of ['-1', '1.234', '1,234', '1,2,3', '100000', 'abc', '1e2', '.']) {
    assert.equal(problemFor({ footHours: amount }), problem, amount);
    assert.equal(problemFor({ carDistance: amount }), problem, amount);
  }
  assert.equal(problemFor({ footHours: '99999.99', carDistance: '7.' }), null);
});

test('takes a decimal comma', () => {
  const read = readTypedEffort({ ...FILLED, footHours: '2,5', carDistance: '0,75' }, 'mi');
  assert.ok(read.status === 'read');
  assert.deepEqual([read.effort.totals.footHours, read.effort.totals.carMiles], [2.5, 0.75]);
});

test('fills the date field with the local date', () => {
  assert.equal(dateFieldValue(Date.UTC(2026, 11, 20, 3, 0)), '2026-12-19');
});

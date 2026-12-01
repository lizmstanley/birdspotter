import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isPaused,
  isRecording,
  isRunning,
  pauseReason,
  pauseSession,
  readCountSession,
  resumeSession,
  SESSION_STORAGE_KEY,
  startSession,
  steppedParticipants,
  stopSession,
  typedSession,
  withBreak,
  withCorrection,
  withCountingOutside,
  withFix,
  withModeFrom,
  withParticipants,
  writeCountSession,
  type CountSession,
  type LocationFix,
} from './countSession.ts';
import { MemoryStorage } from '@birdspotter/birding-core/testing/memoryStorage.ts';
import { fixAt, MINUTE_MS, START_TIME } from './testing/routeFixtures.ts';

function recorded(...fixes: LocationFix[]): CountSession {
  return fixes.reduce(withFix, startSession(START_TIME, null));
}

function pointCount(session: CountSession): number {
  return session.tracks.reduce((sum, track) => sum + track.length, 0);
}

test('keeps a fix that moved at least 20 meters and more than its accuracy', () => {
  const session = recorded(fixAt(0, 1), fixAt(25, 2));
  assert.equal(pointCount(session), 2);
});

test('drops jitter while standing still', () => {
  const session = recorded(fixAt(0, 1), fixAt(8, 2), fixAt(-12, 3), fixAt(15, 4));
  assert.equal(pointCount(session), 1);
});

test('drops a move smaller than the fix accuracy', () => {
  const session = recorded(fixAt(0, 1), fixAt(30, 2, 40));
  assert.equal(pointCount(session), 1);
});

test('drops rough fixes, fixes from before the start, and fixes no newer than the last point', () => {
  const session = recorded(fixAt(0, -1), fixAt(0, 1, 80), fixAt(0, 2), fixAt(100, 2), fixAt(200, 1.5));
  assert.deepEqual(session.tracks, [[{ lng: fixAt(0, 2).lng, lat: fixAt(0, 2).lat, time: fixAt(0, 2).time }]]);
});

test('records nothing after stop', () => {
  const stopped = stopSession(recorded(fixAt(0, 1)), START_TIME + 5 * MINUTE_MS);
  assert.equal(pointCount(withFix(stopped, fixAt(500, 6))), 1);
  assert.equal(stopSession(stopped, START_TIME + 9 * MINUTE_MS).stopTime, START_TIME + 5 * MINUTE_MS);
});

test('a break starts a new track whose first fix is kept even when close', () => {
  const session = withFix(withBreak(recorded(fixAt(0, 1))), fixAt(5, 10));
  assert.deepEqual(
    session.tracks.map((track) => track.length),
    [1, 1]
  );
});

test('repeated breaks with no fix between them leave one empty track', () => {
  const session = withBreak(withBreak(recorded(fixAt(0, 1))));
  assert.deepEqual(
    session.tracks.map((track) => track.length),
    [1, 0]
  );
});

test('gives each new count its own party ID', () => {
  assert.notEqual(startSession(START_TIME, null).partyId, startSession(START_TIME, null).partyId);
});

test('keeps the area, area number, and circle that were active at start', () => {
  const session = startSession(START_TIME, { name: 'Bloomington: Area 12, Richfield', code: '12', circleCode: 'MNBL' });
  assert.equal(session.areaName, 'Bloomington: Area 12, Richfield');
  assert.equal(session.areaCode, '12');
  assert.equal(session.circleCode, 'MNBL');
  const none = startSession(START_TIME, null);
  assert.deepEqual([none.areaName, none.areaCode, none.circleCode], [null, null, null]);
});

test('takes a whole number of participants of at least 1', () => {
  const session = startSession(START_TIME, null);
  assert.equal(withParticipants(session, 4).participants, 4);
  for (const bad of [0, -1, 2.5, Number.NaN]) assert.equal(withParticipants(session, bad), session, String(bad));
});

test('the participants stepper moves one at a time and stops at 1', () => {
  assert.equal(startSession(START_TIME, null).participants, 1);
  assert.equal(steppedParticipants(1, 1), 2);
  assert.equal(steppedParticipants(3, -1), 2);
  assert.equal(steppedParticipants(1, -1), 1);
});

test('records nothing while paused, and after resume only fixes from the resume on, in a new track', () => {
  const paused = pauseSession(recorded(fixAt(0, 1)), START_TIME + 2 * MINUTE_MS);
  assert.equal(isPaused(paused), true);
  assert.equal(isRecording(paused), false);
  assert.equal(pointCount(withFix(paused, fixAt(500, 3))), 1);
  const resumed = resumeSession(paused, START_TIME + 10 * MINUTE_MS);
  assert.deepEqual(resumed.pauses, [
    { start: START_TIME + 2 * MINUTE_MS, end: START_TIME + 10 * MINUTE_MS, reason: 'counter' },
  ]);
  const afterResume = withFix(withFix(resumed, fixAt(500, 9)), fixAt(600, 11));
  assert.deepEqual(
    afterResume.tracks.map((track) => track.map((point) => point.time)),
    [[fixAt(0, 1).time], [fixAt(600, 11).time]]
  );
});

test('pausing a paused count and resuming a recording one change nothing', () => {
  const paused = pauseSession(recorded(fixAt(0, 1)), START_TIME + 2 * MINUTE_MS);
  assert.equal(pauseSession(paused, START_TIME + 3 * MINUTE_MS), paused);
  const running = recorded(fixAt(0, 1));
  assert.equal(resumeSession(running, START_TIME + 3 * MINUTE_MS), running);
});

test('stopping a paused count ends its pause at the stop', () => {
  const paused = pauseSession(recorded(fixAt(0, 1)), START_TIME + 2 * MINUTE_MS);
  const stopped = stopSession(paused, START_TIME + 5 * MINUTE_MS);
  assert.equal(stopped.stopTime, START_TIME + 5 * MINUTE_MS);
  assert.deepEqual(stopped.pauses, [
    { start: START_TIME + 2 * MINUTE_MS, end: START_TIME + 5 * MINUTE_MS, reason: 'counter' },
  ]);
  assert.equal(isPaused(stopped), false);
});

test('a pause from a past time drops the points recorded since, and keeps its reason', () => {
  const session = recorded(fixAt(0, 1), fixAt(100, 2), fixAt(200, 3), fixAt(300, 4));
  const paused = pauseSession(session, fixAt(200, 3).time, 'left-area');
  assert.deepEqual(
    paused.tracks.map((track) => track.map((point) => point.time)),
    [[fixAt(0, 1).time, fixAt(100, 2).time], []]
  );
  assert.deepEqual(paused.pauses, [{ start: fixAt(200, 3).time, end: null, reason: 'left-area' }]);
  assert.equal(pauseReason(paused), 'left-area');
  assert.equal(pauseReason(resumeSession(paused, START_TIME + 9 * MINUTE_MS)), null);
});

test('a pause from a past time starts no earlier than the count or the end of the last pause', () => {
  const resumed = resumeSession(pauseSession(recorded(fixAt(0, 1)), START_TIME + 2 * MINUTE_MS), START_TIME + 5 * MINUTE_MS);
  assert.equal(pauseSession(resumed, START_TIME + 3 * MINUTE_MS, 'left-area').pauses[1].start, START_TIME + 5 * MINUTE_MS);
  assert.equal(pauseSession(startSession(START_TIME, null), START_TIME - MINUTE_MS).pauses[0].start, START_TIME);
});

test('a mode choice holds from its time on, and is refused once stopped', () => {
  const session = withModeFrom(recorded(fixAt(0, 1)), START_TIME + 4 * MINUTE_MS, 'car');
  assert.deepEqual(session.corrections, [{ from: START_TIME + 4 * MINUTE_MS, to: null, mode: 'car' }]);
  const stopped = stopSession(session, START_TIME + 5 * MINUTE_MS);
  assert.equal(withModeFrom(stopped, START_TIME + 6 * MINUTE_MS, 'foot'), stopped);
});

test('saves and restores a session with its area, party details, tracks, corrections, and pauses', () => {
  const storage = new MemoryStorage();
  const withGap = withFix(withBreak(recorded(fixAt(0, 1), fixAt(100, 3))), fixAt(900, 20));
  const withParty = withParticipants(
    { ...withGap, areaName: 'Bloomington: Area 12, Richfield', areaCode: '12', circleCode: 'MNBL' },
    3
  );
  const corrected = withModeFrom(withCorrection(withParty, { from: 1, to: 2, mode: 'car' }), START_TIME + 21 * MINUTE_MS, 'foot');
  const counterPaused = resumeSession(pauseSession(corrected, START_TIME + 22 * MINUTE_MS), START_TIME + 23 * MINUTE_MS);
  const paused = pauseSession(counterPaused, START_TIME + 25 * MINUTE_MS, 'left-area');
  const session = stopSession(withCountingOutside(paused, true), START_TIME + 30 * MINUTE_MS);
  assert.equal(writeCountSession(storage, session), true);
  const read = readCountSession(storage);
  assert.equal(read.status, 'found');
  if (read.status !== 'found') return;
  assert.equal(read.session.stopTime, session.stopTime);
  assert.equal(read.session.areaName, session.areaName);
  assert.equal(read.session.partyId, session.partyId);
  assert.equal(read.session.areaCode, '12');
  assert.equal(read.session.circleCode, 'MNBL');
  assert.equal(read.session.participants, 3);
  assert.equal(read.session.isCountingOutside, true);
  assert.deepEqual(read.session.corrections, session.corrections);
  assert.deepEqual(read.session.pauses, session.pauses);
  assert.deepEqual(
    read.session.pauses.map((pause) => pause.reason),
    ['counter', 'left-area']
  );
  assert.deepEqual(
    read.session.tracks.map((track) => track.map((point) => point.time)),
    session.tracks.map((track) => track.map((point) => point.time))
  );
  assert.ok(Math.abs(read.session.tracks[1][0].lat - session.tracks[1][0].lat) < 1e-6);
});

test('restores a running count saved by the version before pauses, its feeder hours left behind', () => {
  const storage = new MemoryStorage();
  const savedBeforePauses = {
    version: 1,
    partyId: '0f8b6c1e-2d4a-4b7e-9c3f-5a6d7e8f9a0b',
    startTime: START_TIME,
    stopTime: null,
    areaName: 'Bloomington: Area 12, Richfield',
    areaCode: '12',
    circleCode: 'MNBL',
    participants: 2,
    feederHours: 1.5,
    tracks: [[[-93.3, 44.85, START_TIME + MINUTE_MS]]],
    corrections: [{ from: START_TIME, to: START_TIME + MINUTE_MS, mode: 'car' }],
  };
  storage.setItem(SESSION_STORAGE_KEY, JSON.stringify(savedBeforePauses));
  const read = readCountSession(storage);
  assert.equal(read.status, 'found');
  if (read.status !== 'found') return;
  assert.deepEqual(read.session, {
    partyId: savedBeforePauses.partyId,
    startTime: START_TIME,
    stopTime: null,
    areaName: 'Bloomington: Area 12, Richfield',
    areaCode: '12',
    circleCode: 'MNBL',
    participants: 2,
    tracks: [[{ lng: -93.3, lat: 44.85, time: START_TIME + MINUTE_MS }]],
    corrections: [{ from: START_TIME, to: START_TIME + MINUTE_MS, mode: 'car' }],
    pauses: [],
    isCountingOutside: false,
    typedTotals: null,
  });
});

test('restores a count saved by the version before typed effort, with its pause reasons and counting outside', () => {
  const storage = new MemoryStorage();
  const { typedTotals, ...good } = JSON.parse(writeAndRead(startSession(START_TIME, null)));
  assert.equal(typedTotals, null);
  const pauses = [{ start: START_TIME + MINUTE_MS, end: START_TIME + 2 * MINUTE_MS, reason: 'left-area' }];
  storage.setItem(SESSION_STORAGE_KEY, JSON.stringify({ ...good, version: 3, pauses, isCountingOutside: true }));
  const read = readCountSession(storage);
  assert.equal(read.status, 'found');
  if (read.status !== 'found') return;
  assert.deepEqual(read.session.pauses, pauses);
  assert.equal(read.session.isCountingOutside, true);
  assert.equal(read.session.typedTotals, null);
});

test('a typed count is stopped, has no route, and keeps the active area and the typed effort', () => {
  const totals = { carHours: 5.25, footHours: 2.5, carMiles: 40.1, footMiles: 3 };
  const area = { name: 'Bloomington: Area 12, Richfield', code: '12', circleCode: 'MNBL' };
  const effort = { startTime: START_TIME, stopTime: START_TIME + 480 * MINUTE_MS, participants: 4, totals };
  const session = typedSession(effort, area, 'party-1');
  assert.deepEqual(session, {
    partyId: 'party-1',
    startTime: START_TIME,
    stopTime: START_TIME + 480 * MINUTE_MS,
    areaName: area.name,
    areaCode: '12',
    circleCode: 'MNBL',
    participants: 4,
    tracks: [[]],
    corrections: [],
    pauses: [],
    isCountingOutside: false,
    typedTotals: totals,
  });
  assert.equal(isRunning(session), false);
  assert.equal(isRecording(session), false);
  assert.notEqual(typedSession(effort, null).partyId, typedSession(effort, null).partyId);
  assert.equal(typedSession(effort, null).areaCode, null);
});

test('saves and restores a typed count with its typed effort', () => {
  const totals = { carHours: 5.25, footHours: 0, carMiles: 40.1, footMiles: 0.75 };
  const effort = { startTime: START_TIME, stopTime: START_TIME + 60 * MINUTE_MS, participants: 2, totals };
  const session = typedSession(effort, null);
  const storage = new MemoryStorage();
  assert.equal(writeCountSession(storage, session), true);
  assert.deepEqual(readCountSession(storage), { status: 'found', session });
});

test('restores a count saved by the version before pause reasons, each pause by the counter', () => {
  const storage = new MemoryStorage();
  const good = JSON.parse(writeAndRead(startSession(START_TIME, null)));
  const savedBeforeReasons = { ...good, version: 2, pauses: [{ start: START_TIME + MINUTE_MS, end: null }] };
  storage.setItem(SESSION_STORAGE_KEY, JSON.stringify(savedBeforeReasons));
  const read = readCountSession(storage);
  assert.equal(read.status, 'found');
  if (read.status !== 'found') return;
  assert.deepEqual(read.session.pauses, [{ start: START_TIME + MINUTE_MS, end: null, reason: 'counter' }]);
  assert.equal(read.session.isCountingOutside, false);
});

test('reports no session when nothing is saved', () => {
  assert.deepEqual(readCountSession(new MemoryStorage()), { status: 'none' });
});

test('reports a saved session it cannot read', () => {
  const good = JSON.parse(writeAndRead(startSession(START_TIME, null)));
  const totals = { carHours: 1, footHours: 2, carMiles: 3, footMiles: 4 };
  const effort = { startTime: START_TIME, stopTime: START_TIME + MINUTE_MS, participants: 1, totals };
  const typed = JSON.parse(writeAndRead(typedSession(effort, null)));
  const cases = [
    'not json',
    JSON.stringify({ ...good, version: 5 }),
    JSON.stringify({ ...good, typedTotals: undefined }),
    JSON.stringify({ ...good, typedTotals: 'none' }),
    JSON.stringify({ ...typed, typedTotals: { ...typed.typedTotals, carHours: -1 } }),
    JSON.stringify({ ...typed, typedTotals: { ...typed.typedTotals, footMiles: '3' } }),
    JSON.stringify({ ...typed, typedTotals: { carHours: 1, footHours: 1, carMiles: 1 } }),
    JSON.stringify({ ...typed, stopTime: null }),
    JSON.stringify({ ...good, version: undefined }),
    JSON.stringify({ ...good, pauses: undefined }),
    JSON.stringify({ ...good, pauses: [{ start: 'noon', end: null, reason: 'counter' }] }),
    JSON.stringify({ ...good, pauses: [{ start: 1, end: null }] }),
    JSON.stringify({ ...good, isCountingOutside: undefined }),
    JSON.stringify({ ...good, isCountingOutside: 'yes' }),
    JSON.stringify({ ...good, pauses: [{ start: 1, end: null, reason: 'lunch' }] }),
    JSON.stringify({ ...good, participants: 0 }),
    JSON.stringify({ ...good, participants: 1.5 }),
    JSON.stringify({ ...good, areaCode: 12 }),
    JSON.stringify({ ...good, circleCode: 12 }),
    JSON.stringify({ ...good, partyId: '' }),
    JSON.stringify({ ...good, partyId: undefined }),
    JSON.stringify({ ...good, partyId: 12 }),
    JSON.stringify({ ...good, areaName: 12 }),
    JSON.stringify({ ...good, tracks: [[[1, 2]]] }),
    JSON.stringify({ ...good, corrections: [{ from: 1, to: 2, mode: 'boat' }] }),
    JSON.stringify({ ...good, stopTime: 'later' }),
  ];
  for (const text of cases) {
    const storage = new MemoryStorage();
    storage.setItem(SESSION_STORAGE_KEY, text);
    assert.deepEqual(readCountSession(storage), { status: 'unreadable' }, text);
  }
});

test('reports a blocked save and removes the session when cleared', () => {
  const storage = new MemoryStorage();
  writeCountSession(storage, startSession(START_TIME, null));
  assert.equal(writeCountSession(storage, null), true);
  assert.equal(storage.getItem(SESSION_STORAGE_KEY), null);
  storage.isBlocked = true;
  assert.equal(writeCountSession(storage, startSession(START_TIME, null)), false);
});

function writeAndRead(session: CountSession): string {
  const storage = new MemoryStorage();
  writeCountSession(storage, session);
  return storage.getItem(SESSION_STORAGE_KEY) ?? '';
}

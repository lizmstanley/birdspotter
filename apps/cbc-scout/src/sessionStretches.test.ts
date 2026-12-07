import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  pauseSession,
  resumeSession,
  startSession,
  stopSession,
  withBreak,
  withCorrection,
  withFix,
  withModeFrom,
  typedSession,
  type CountSession,
} from './countSession.ts';
import { currentMode, sessionStretches, sessionTotals } from './sessionStretches.ts';
import { fixAt, MINUTE_MS, START_TIME } from './testing/routeFixtures.ts';

const METERS_PER_MILE = 1609.344;

/** Fixes every minute from `fromMinute`, moving `metersPerMinute` north from `fromMeters`. */
function walk(session: CountSession, fromMeters: number, fromMinute: number, minutes: number, metersPerMinute: number) {
  let current = session;
  for (let step = 1; step <= minutes; step += 1) {
    current = withFix(current, fixAt(fromMeters + step * metersPerMinute, fromMinute + step));
  }
  return current;
}

function started(): CountSession {
  return withFix(startSession(START_TIME, null), fixAt(0, 0));
}

function near(actual: number, expected: number, tolerance = 0.005): void {
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} is not near ${expected}`);
}

test('a slow route is one stretch on foot with its miles', () => {
  const session = walk(started(), 0, 0, 20, 80);
  const stretches = sessionStretches(session);
  assert.deepEqual(
    stretches.map((stretch) => stretch.mode),
    ['foot']
  );
  near(stretches[0].miles, 1600 / METERS_PER_MILE);
});

test('a fast stretch after walking is by car', () => {
  const session = walk(walk(started(), 0, 0, 10, 80), 800, 10, 10, 800);
  const stretches = sessionStretches(session);
  assert.deepEqual(
    stretches.map((stretch) => stretch.mode),
    ['foot', 'car']
  );
  near(stretches[1].miles, 8000 / METERS_PER_MILE);
});

test('a short run of the other mode joins the stretch before it', () => {
  const walked = walk(started(), 0, 0, 10, 80);
  const burst = walk(walked, 800, 10, 1, 600);
  const session = walk(burst, 1400, 11, 10, 80);
  assert.deepEqual(
    sessionStretches(session).map((stretch) => stretch.mode),
    ['foot']
  );
});

test('a gap is a straight line, counted in the miles and in the gap miles', () => {
  const beforeGap = walk(started(), 0, 0, 5, 80);
  const session = walk(withFix(withBreak(beforeGap), fixAt(2400, 15)), 2400, 15, 5, 80);
  const stretches = sessionStretches(session);
  assert.deepEqual(
    stretches.map((stretch) => [stretch.mode, stretch.isGap]),
    [
      ['foot', false],
      ['car', true],
      ['foot', false],
    ]
  );
  near(stretches[1].miles, 2000 / METERS_PER_MILE);
  const totals = sessionTotals(session, stretches, START_TIME + 20 * MINUTE_MS);
  near(totals.gapMiles, 2000 / METERS_PER_MILE);
  near(totals.carMiles, 2000 / METERS_PER_MILE);
  near(totals.footMiles, 800 / METERS_PER_MILE);
});

test('a corrected stretch keeps its mode as more points arrive', () => {
  const walked = walk(started(), 0, 0, 10, 80);
  const [stretch] = sessionStretches(walked);
  const corrected = withCorrection(walked, { from: stretch.startTime, to: stretch.endTime, mode: 'car' });
  const session = walk(corrected, 800, 10, 10, 80);
  const stretches = sessionStretches(session);
  assert.deepEqual(
    stretches.map((item) => [item.mode, item.startTime, item.endTime]),
    [
      ['car', START_TIME, START_TIME + 10 * MINUTE_MS],
      ['foot', START_TIME + 10 * MINUTE_MS, START_TIME + 20 * MINUTE_MS],
    ]
  );
});

test('foot and car hours add up to the time from start to stop, edges going to the nearest stretch', () => {
  const firstFix = withFix(startSession(START_TIME, null), fixAt(0, 10));
  const driven = walk(firstFix, 0, 10, 20, 800);
  const walked = walk(driven, 16_000, 30, 20, 80);
  const session = stopSession(walked, START_TIME + 60 * MINUTE_MS);
  const totals = sessionTotals(session, sessionStretches(session), Date.now());
  near(totals.totalHours, 1);
  near(totals.carHours, 30 / 60);
  near(totals.footHours, 30 / 60);
});

test('with no route, all the time is on foot and no miles', () => {
  const session = startSession(START_TIME, null);
  const totals = sessionTotals(session, sessionStretches(session), START_TIME + 90 * MINUTE_MS);
  assert.deepEqual(totals, { totalHours: 1.5, footHours: 1.5, carHours: 0, footMiles: 0, carMiles: 0, gapMiles: 0 });
});

test('a move across a pause adds no miles, no gap, and no line, and paused time adds no hours', () => {
  const beforePause = walk(started(), 0, 0, 10, 80);
  const paused = pauseSession(beforePause, START_TIME + 10.5 * MINUTE_MS);
  const resumed = resumeSession(paused, START_TIME + 40 * MINUTE_MS);
  const session = stopSession(walk(withFix(resumed, fixAt(20_000, 40)), 20_000, 40, 10, 80), START_TIME + 60 * MINUTE_MS);
  const stretches = sessionStretches(session);
  assert.deepEqual(
    stretches.map((stretch) => [stretch.mode, stretch.isGap, stretch.startTime]),
    [
      ['foot', false, START_TIME],
      ['foot', false, START_TIME + 40 * MINUTE_MS],
    ]
  );
  const totals = sessionTotals(session, stretches, Date.now());
  near(totals.totalHours, 30.5 / 60);
  near(totals.footHours, 30.5 / 60);
  near(totals.carHours, 0);
  near(totals.gapMiles, 0);
  near(totals.footMiles, 1600 / METERS_PER_MILE);
});

test('while still paused, the clock stays where the pause began', () => {
  const session = pauseSession(walk(started(), 0, 0, 10, 80), START_TIME + 10 * MINUTE_MS);
  const totals = sessionTotals(session, sessionStretches(session), START_TIME + 50 * MINUTE_MS);
  near(totals.totalHours, 10 / 60);
});

test('a pause from a past time counts neither the miles nor the hours since then', () => {
  const walked = walk(started(), 0, 0, 20, 80);
  const session = pauseSession(walked, START_TIME + 10 * MINUTE_MS, 'left-area');
  const totals = sessionTotals(session, sessionStretches(session), START_TIME + 20 * MINUTE_MS);
  near(totals.totalHours, 10 / 60);
  near(totals.footMiles, 720 / METERS_PER_MILE);
});

test('a mode chosen from now on wins over speed until another is chosen', () => {
  const choseCar = withModeFrom(started(), START_TIME, 'car');
  const slowDrive = walk(choseCar, 0, 0, 10, 80);
  const choseFoot = withModeFrom(slowDrive, START_TIME + 10 * MINUTE_MS, 'foot');
  const session = walk(choseFoot, 800, 10, 10, 80);
  const stretches = sessionStretches(session);
  assert.deepEqual(
    stretches.map((stretch) => [stretch.mode, stretch.startTime]),
    [
      ['car', START_TIME],
      ['foot', START_TIME + 10 * MINUTE_MS],
    ]
  );
  const totals = sessionTotals(session, stretches, START_TIME + 20 * MINUTE_MS);
  near(totals.carHours, 10 / 60);
  near(totals.footHours, 10 / 60);
});

test('a stretch correction made after a mode choice wins over it', () => {
  const chose = walk(withModeFrom(started(), START_TIME, 'car'), 0, 0, 10, 80);
  const [stretch] = sessionStretches(chose);
  const session = withCorrection(chose, { from: stretch.startTime, to: stretch.endTime, mode: 'foot' });
  assert.deepEqual(
    sessionStretches(session).map((item) => item.mode),
    ['foot']
  );
});

test('time after the last point follows a mode chosen after it', () => {
  const walked = walk(started(), 0, 0, 10, 80);
  const session = withModeFrom(walked, START_TIME + 20 * MINUTE_MS, 'car');
  const stretches = sessionStretches(session);
  const totals = sessionTotals(session, stretches, START_TIME + 30 * MINUTE_MS);
  near(totals.footHours, 20 / 60);
  near(totals.carHours, 10 / 60);
});

test('the current mode is the latest choice, else the last stretch, else on foot', () => {
  const nothing = startSession(START_TIME, null);
  assert.equal(currentMode(nothing, [], START_TIME), 'foot');
  const driven = walk(started(), 0, 0, 10, 800);
  assert.equal(currentMode(driven, sessionStretches(driven), START_TIME + 10 * MINUTE_MS), 'car');
  const chose = withModeFrom(driven, START_TIME + 12 * MINUTE_MS, 'foot');
  assert.equal(currentMode(chose, sessionStretches(chose), START_TIME + 11 * MINUTE_MS), 'foot');
});

test('a fix just after a mode choice does not flip the current mode back', () => {
  const walked = walk(started(), 0, 0, 10, 80);
  const chose = withModeFrom(walked, START_TIME + 19.9 * MINUTE_MS, 'car');
  const session = withFix(chose, fixAt(880, 20));
  assert.equal(currentMode(session, sessionStretches(session), START_TIME + 20 * MINUTE_MS), 'car');
});

test('a clock behind the start counts no time', () => {
  const session = startSession(START_TIME, null);
  const totals = sessionTotals(session, sessionStretches(session), START_TIME - 60 * MINUTE_MS);
  assert.equal(totals.totalHours, 0);
});

test('a typed count totals its typed effort, not its empty route', () => {
  const totals = { carHours: 5.25, footHours: 4, carMiles: 41.86, footMiles: 3.2 };
  const effort = { startTime: START_TIME, stopTime: START_TIME + 570 * MINUTE_MS, participants: 1, totals };
  assert.deepEqual(sessionTotals(typedSession(effort, null), [], effort.stopTime), { ...totals, totalHours: 9.25, gapMiles: 0 });
});

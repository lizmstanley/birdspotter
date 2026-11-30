import { test } from 'node:test';
import assert from 'node:assert/strict';
import { areaPausePrompt, isCountArea, shouldPauseOnOutside } from './areaPause.ts';
import type { AreaStatus } from './areaStatus.ts';
import { pauseSession, resumeSession, startSession, stopSession, withCountingOutside } from './countSession.ts';
import { areaData } from './testing/areaFixtures.ts';
import { MINUTE_MS, START_TIME } from './testing/routeFixtures.ts';

const IN_AREA: AreaStatus = { kind: 'in-area', areaName: 'Area 12' };
const OUTSIDE_AREA: AreaStatus = { kind: 'outside-area' };
const PAUSE_START = START_TIME + 5 * MINUTE_MS;
const running = startSession(START_TIME, { name: 'Bloomington: Area 12', code: '12', circleCode: 'MNBL' });
const leftArea = pauseSession(running, PAUSE_START, 'left-area');

test('warns while outside, and asks to resume once back in', () => {
  assert.equal(areaPausePrompt(leftArea, OUTSIDE_AREA, null), 'left');
  assert.equal(areaPausePrompt(leftArea, IN_AREA, null), 'back');
});

test('shows nothing until the status is known, so a reload back in the area does not say it was left', () => {
  assert.equal(areaPausePrompt(leftArea, null, null), null);
});

test('shows nothing unless the count is paused on leaving its area', () => {
  assert.equal(areaPausePrompt(null, OUTSIDE_AREA, null), null);
  assert.equal(areaPausePrompt(running, OUTSIDE_AREA, null), null);
  assert.equal(areaPausePrompt(pauseSession(running, PAUSE_START), IN_AREA, null), null);
  assert.equal(areaPausePrompt(resumeSession(leftArea, PAUSE_START + MINUTE_MS), IN_AREA, null), null);
  assert.equal(areaPausePrompt(stopSession(leftArea, PAUSE_START + MINUTE_MS), OUTSIDE_AREA, null), null);
});

test('keeping paused on the warning still asks once back in, and keeping paused then asks nothing more', () => {
  const keptOnWarning = { pauseStart: PAUSE_START, prompt: 'left' } as const;
  assert.equal(areaPausePrompt(leftArea, OUTSIDE_AREA, keptOnWarning), null);
  assert.equal(areaPausePrompt(leftArea, IN_AREA, keptOnWarning), 'back');
  const keptOnReturn = { pauseStart: PAUSE_START, prompt: 'back' } as const;
  assert.equal(areaPausePrompt(leftArea, IN_AREA, keptOnReturn), null);
  assert.equal(areaPausePrompt(leftArea, OUTSIDE_AREA, keptOnReturn), null);
});

test('a choice made for an earlier pause does not hide the prompt for a new one', () => {
  const resumed = resumeSession(leftArea, PAUSE_START + MINUTE_MS);
  const leftAgain = pauseSession(resumed, PAUSE_START + 2 * MINUTE_MS, 'left-area');
  assert.equal(areaPausePrompt(leftAgain, OUTSIDE_AREA, { pauseStart: PAUSE_START, prompt: 'back' }), 'left');
});

test('the status speaks for the count only in the area and circle the count started in', () => {
  const area = areaData({ areaCode: '12', circleCode: 'MNBL' });
  assert.equal(isCountArea(running, area), true);
  assert.equal(isCountArea(running, areaData({ areaCode: '13', circleCode: 'MNBL' })), false);
  assert.equal(isCountArea(running, areaData({ areaCode: '12', circleCode: 'MNMP' })), false);
  assert.equal(isCountArea(startSession(START_TIME, null), area), false);
  assert.equal(isCountArea(running, null), false);
  assert.equal(isCountArea(null, area), false);
});

test('leaving pauses a recording count, and so does being found outside unless the counter chose to count outside', () => {
  const resumedInside = resumeSession(leftArea, PAUSE_START + MINUTE_MS);
  const countingOutside = withCountingOutside(resumedInside, true);
  assert.equal(shouldPauseOnOutside(running, 'left'), true);
  assert.equal(shouldPauseOnOutside(running, 'found'), true);
  assert.equal(shouldPauseOnOutside(resumedInside, 'found'), true);
  assert.equal(shouldPauseOnOutside(countingOutside, 'found'), false);
  assert.equal(shouldPauseOnOutside(countingOutside, 'left'), true);
  assert.equal(shouldPauseOnOutside(leftArea, 'left'), false);
  assert.equal(shouldPauseOnOutside(stopSession(running, PAUSE_START), 'left'), false);
});

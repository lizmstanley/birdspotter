import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countDetailsKey } from './countDetails.ts';
import { pauseSession, startSession, stopSession, withParticipants } from './countSession.ts';
import { MINUTE_MS, START_TIME } from './testing/routeFixtures.ts';

test('a count keeps its details key while it runs, pauses, and changes', () => {
  const running = startSession(START_TIME, null);
  const changed = withParticipants(pauseSession(running, START_TIME + MINUTE_MS), 3);
  assert.equal(countDetailsKey(changed), countDetailsKey(running));
});

test('stopping a count gives its details a new key', () => {
  const running = startSession(START_TIME, null);
  assert.notEqual(countDetailsKey(stopSession(running, START_TIME + MINUTE_MS)), countDetailsKey(running));
});

test('a new count started at the same time as the last one gets its own details key', () => {
  const first = startSession(START_TIME, null);
  assert.notEqual(countDetailsKey(startSession(START_TIME, null)), countDetailsKey(first));
});

test('no count has no details key', () => {
  assert.equal(countDetailsKey(null), null);
});

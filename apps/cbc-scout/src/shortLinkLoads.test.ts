import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ShortLinkLoads } from './shortLinkLoads.ts';

test('a load with no choice made meanwhile is the latest and the last pending', () => {
  const loads = new ShortLinkLoads();
  const load = loads.start();
  assert.deepEqual(loads.finish(load), { isLatestChoice: true, isLastPending: true });
});

test('a choice made while a link loads makes that load no longer the latest', () => {
  const loads = new ShortLinkLoads();
  const load = loads.start();
  loads.recordChoice();
  assert.equal(loads.finish(load).isLatestChoice, false);
});

test('the loading notice stays until the last of two loads finishes', () => {
  const loads = new ShortLinkLoads();
  const first = loads.start();
  const second = loads.start();
  assert.equal(loads.finish(first).isLastPending, false);
  assert.equal(loads.finish(second).isLastPending, true);
});

test('a load that finishes first and becomes active makes the other load no longer the latest', () => {
  const loads = new ShortLinkLoads();
  const first = loads.start();
  const second = loads.start();
  assert.equal(loads.finish(first).isLatestChoice, true);
  loads.recordChoice();
  assert.equal(loads.finish(second).isLatestChoice, false);
});

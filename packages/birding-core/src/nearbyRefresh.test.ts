import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EBIRD_DATA_LIFETIME_MS } from './ebird.ts';
import {
  fetchAgainAt,
  heldAfterFailure,
  holdDateWhen,
  hotspotsDelayMs,
  isWithinLifetime,
  lifetimeEnd,
  RETRY_AFTER_ERROR_MS,
  sightingsDelayMs,
  type FetchOutcome,
} from './nearbyRefresh.ts';

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;
const loaded: FetchOutcome = { error: null, keyProblem: null, hasNoSignal: false };
const failed: FetchOutcome = { error: 'ebird: the sightings request failed. (HTTP 503)', keyProblem: null, hasNoSignal: false };
const rejected: FetchOutcome = { error: 'eBird rejected the key.', keyProblem: 'rejected', hasNoSignal: false };
const unsendable: FetchOutcome = { error: "The key can't be sent.", keyProblem: 'unsendable', hasNoSignal: false };
const savedForNoSignal: FetchOutcome = { error: null, keyProblem: null, hasNoSignal: true };
const noSignalNoCopy: FetchOutcome = { error: 'ebird: eBird could not be reached.', keyProblem: null, hasNoSignal: true };

test('sightings that loaded are fetched again at the refresh interval', () => {
  assert.equal(sightingsDelayMs(loaded, FIFTEEN_MINUTES_MS), FIFTEEN_MINUTES_MS);
});

test('hotspots that loaded are not fetched again on a schedule', () => {
  assert.equal(hotspotsDelayMs(loaded, FIFTEEN_MINUTES_MS), null);
});

test('a failed fetch of either list is retried after a minute', () => {
  assert.equal(sightingsDelayMs(failed, FIFTEEN_MINUTES_MS), RETRY_AFTER_ERROR_MS);
  assert.equal(hotspotsDelayMs(failed, FIFTEEN_MINUTES_MS), RETRY_AFTER_ERROR_MS);
});

test('with no signal, either list is retried after a minute, with or without a saved copy', () => {
  for (const outcome of [savedForNoSignal, noSignalNoCopy]) {
    assert.equal(sightingsDelayMs(outcome, FIFTEEN_MINUTES_MS), RETRY_AFTER_ERROR_MS);
    assert.equal(hotspotsDelayMs(outcome, FIFTEEN_MINUTES_MS), RETRY_AFTER_ERROR_MS);
  }
});

test('after a rejected key or one that cannot be sent, either list is tried again at the refresh interval', () => {
  for (const outcome of [rejected, unsendable]) {
    assert.equal(sightingsDelayMs(outcome, FIFTEEN_MINUTES_MS), FIFTEEN_MINUTES_MS);
    assert.equal(hotspotsDelayMs(outcome, FIFTEEN_MINUTES_MS), FIFTEEN_MINUTES_MS);
  }
});

test('data is shown until it is 6 hours old, and no data is never shown', () => {
  const fetchedAt = 1_000_000;
  assert.equal(isWithinLifetime(fetchedAt, fetchedAt + EBIRD_DATA_LIFETIME_MS - 1, null), true);
  assert.equal(isWithinLifetime(fetchedAt, fetchedAt + EBIRD_DATA_LIFETIME_MS, null), false);
  assert.equal(isWithinLifetime(null, fetchedAt, null), false);
});

test('after a failed fetch, held data stays until it is 6 hours old, then is dropped', () => {
  const fetchedAt = 1_000_000;
  const last = { data: ['row'], fetchedAt };
  assert.deepEqual(heldAfterFailure(last, fetchedAt + EBIRD_DATA_LIFETIME_MS - 1, false, null), last);
  assert.equal(heldAfterFailure(last, fetchedAt + EBIRD_DATA_LIFETIME_MS, false, null), null);
  assert.equal(heldAfterFailure({ data: [], fetchedAt: null }, fetchedAt, false, null), null);
  assert.equal(heldAfterFailure(null, fetchedAt, false, null), null);
});

test('after a key problem, data fetched under the earlier key is dropped', () => {
  const fetchedAt = 1_000_000;
  assert.equal(heldAfterFailure({ data: ['row'], fetchedAt }, fetchedAt + 1000, true, null), null);
});

test('a list is fetched again after its delay, or when its data turns 6 hours old if that comes first', () => {
  const now = 50_000_000;
  const oldFetch = now - EBIRD_DATA_LIFETIME_MS + 1000;
  assert.equal(fetchAgainAt(now, FIFTEEN_MINUTES_MS, now, null), now + FIFTEEN_MINUTES_MS);
  assert.equal(fetchAgainAt(now, FIFTEEN_MINUTES_MS, oldFetch, null), oldFetch + EBIRD_DATA_LIFETIME_MS);
  assert.equal(fetchAgainAt(now, null, oldFetch, null), oldFetch + EBIRD_DATA_LIFETIME_MS);
  assert.equal(fetchAgainAt(now, RETRY_AFTER_ERROR_MS, null, null), now + RETRY_AFTER_ERROR_MS);
  assert.equal(fetchAgainAt(now, null, null, null), null);
});

const HOLD_DATE = '2026-12-19';
const countDayMorning = new Date(2026, 11, 19, 7, 0).getTime();
const countDayEnd = new Date(2026, 11, 20).getTime();

test('on the hold date, data fetched that day stays until the day ends', () => {
  assert.equal(lifetimeEnd(countDayMorning, HOLD_DATE), countDayEnd);
  assert.equal(isWithinLifetime(countDayMorning, countDayEnd - 1, HOLD_DATE), true);
  assert.equal(isWithinLifetime(countDayMorning, countDayEnd, HOLD_DATE), false);
});

test('data fetched before the hold date keeps the 6-hour limit', () => {
  const eveningBefore = new Date(2026, 11, 18, 22, 0).getTime();
  assert.equal(lifetimeEnd(eveningBefore, HOLD_DATE), eveningBefore + EBIRD_DATA_LIFETIME_MS);
});

test('data fetched late on the hold date keeps its 6 hours past midnight', () => {
  const lateEvening = new Date(2026, 11, 19, 22, 0).getTime();
  assert.equal(lifetimeEnd(lateEvening, HOLD_DATE), lateEvening + EBIRD_DATA_LIFETIME_MS);
});

test('with no signal on the hold date, held data stays past 6 hours and is dropped at midnight', () => {
  const last = { data: ['row'], fetchedAt: countDayMorning };
  const afternoon = countDayMorning + EBIRD_DATA_LIFETIME_MS + 1;
  assert.deepEqual(heldAfterFailure(last, afternoon, false, HOLD_DATE), last);
  assert.equal(heldAfterFailure(last, afternoon, false, null), null);
  assert.equal(heldAfterFailure(last, countDayEnd, false, HOLD_DATE), null);
  assert.equal(heldAfterFailure(last, afternoon, true, HOLD_DATE), null);
});

test('data held with no signal on the hold date is fetched again after the delay, not at 6 hours', () => {
  const afternoon = countDayMorning + EBIRD_DATA_LIFETIME_MS + 1;
  assert.equal(fetchAgainAt(afternoon, RETRY_AFTER_ERROR_MS, countDayMorning, HOLD_DATE), afternoon + RETRY_AFTER_ERROR_MS);
  assert.equal(fetchAgainAt(countDayEnd - 1000, RETRY_AFTER_ERROR_MS, countDayMorning, HOLD_DATE), countDayEnd);
});

test('data loaded with a signal on the hold date keeps its 6 hours; only no-signal data is held to midnight', () => {
  assert.equal(holdDateWhen(false, HOLD_DATE), null);
  assert.equal(holdDateWhen(true, HOLD_DATE), HOLD_DATE);
  const withSignal = holdDateWhen(false, HOLD_DATE);
  assert.equal(fetchAgainAt(countDayMorning, null, countDayMorning, withSignal), countDayMorning + EBIRD_DATA_LIFETIME_MS);
});

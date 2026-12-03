import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AudubonCircleListError } from '@birdspotter/birding-core/errors.ts';
import { circleResultLabel, circleSearchFailedMessage, NO_CIRCLES_NEAR_MESSAGE, NO_SIGNAL_LIST_MESSAGE } from './circleSearch.ts';

test('a circle list that fails with no signal says the first download needs one', () => {
  assert.equal(circleSearchFailedMessage(new AudubonCircleListError(null), false), NO_SIGNAL_LIST_MESSAGE);
});

test('a circle list that fails with a signal says why', () => {
  assert.equal(
    circleSearchFailedMessage(new AudubonCircleListError(503), true),
    "audubonCircleList: Audubon's circle list could not be loaded. (HTTP 503)"
  );
});

test('another search failure shows its own message even with no signal', () => {
  assert.equal(circleSearchFailedMessage(new Error('boom'), false), 'boom');
});

test('the nearby message names the distance in miles and km', () => {
  assert.match(NO_CIRCLES_NEAR_MESSAGE, /^No circle within 50 miles \(80 km\)/);
});

test('a found circle names its state only when Audubon lists one', () => {
  assert.equal(circleResultLabel({ code: 'MNMI', name: 'Minneapolis North', state: 'MN' }), 'Minneapolis North, MN (MNMI)');
  assert.equal(circleResultLabel({ code: 'MNMI', name: 'Minneapolis North', state: '' }), 'Minneapolis North (MNMI)');
});

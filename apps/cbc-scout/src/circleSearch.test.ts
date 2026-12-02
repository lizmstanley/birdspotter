import { test } from 'node:test';
import assert from 'node:assert/strict';
import { circleResultLabel, NO_SIGNAL_SEARCH_MESSAGE, noCirclesMessage } from './circleSearch.ts';

test('a search that finds nothing with no signal says it needs one', () => {
  assert.equal(noCirclesMessage(false), NO_SIGNAL_SEARCH_MESSAGE);
  assert.match(noCirclesMessage(true), /^No circle matched/);
});

test('a found circle names its state only when Audubon lists one', () => {
  assert.equal(circleResultLabel({ code: 'MNMI', name: 'Minneapolis North', state: 'US-MN' }), 'Minneapolis North, US-MN (MNMI)');
  assert.equal(circleResultLabel({ code: 'MNMI', name: 'Minneapolis North', state: '' }), 'Minneapolis North (MNMI)');
});

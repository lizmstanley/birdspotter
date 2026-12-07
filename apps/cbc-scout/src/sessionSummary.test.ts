import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gapNote } from './sessionSummary.ts';

test('the gap note names the unit the counter set', () => {
  assert.equal(gapNote(1.004, 'mi'), '1.00 of these miles are straight lines across gaps in the route.');
  assert.equal(gapNote(1.004, 'km'), '1.62 of these kilometers are straight lines across gaps in the route.');
});

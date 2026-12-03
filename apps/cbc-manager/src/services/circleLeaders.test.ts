import { test } from 'node:test';
import assert from 'node:assert/strict';
import { circleLeadersText } from './circleLeaders.ts';

test('leaders read as one line, with an email only when Audubon lists one', () => {
  const text = circleLeadersText({
    status: 'loaded',
    leaders: [
      { name: 'Pat Compiler', email: 'pat@example.com' },
      { name: 'Sam Helper', email: null },
    ],
  });
  assert.equal(text, 'Pat Compiler (pat@example.com), Sam Helper');
});

test('loading, failed, and none listed each say so', () => {
  assert.equal(circleLeadersText({ status: 'loading' }), 'Loading…');
  assert.equal(circleLeadersText({ status: 'failed' }), 'Could not load from Audubon');
  assert.equal(circleLeadersText({ status: 'loaded', leaders: [] }), 'None listed');
});

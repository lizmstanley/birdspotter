import { test } from 'node:test';
import assert from 'node:assert/strict';
import { messageAfterKeySave, UNCHECKED_KEY_TEXT } from './keySaveMessage.ts';

test('a key eBird could not check replaces the message line with the unchecked text', () => {
  assert.equal(messageAfterKeySave('Location is off.', false), UNCHECKED_KEY_TEXT);
});

test('a checked key clears an earlier unchecked text', () => {
  assert.equal(messageAfterKeySave(UNCHECKED_KEY_TEXT, true), null);
});

test('a checked key leaves any other message in place', () => {
  assert.equal(messageAfterKeySave('Location is off.', true), 'Location is off.');
  assert.equal(messageAfterKeySave(null, true), null);
});

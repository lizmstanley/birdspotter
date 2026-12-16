import assert from 'node:assert/strict';
import { test } from 'node:test';
import { KEY_ADDS_TEXT, NO_SIGHTINGS_TEXT, sightingsKeyPrompt } from './keyPrompt.ts';

test('a saved key shows the eBird lists with no prompt', () => {
  assert.equal(sightingsKeyPrompt(true, true), null);
  assert.equal(sightingsKeyPrompt(true, false), null);
});

test('no key with iNaturalist shown says what a key adds, beside the iNaturalist list', () => {
  const prompt = sightingsKeyPrompt(false, true);
  assert.equal(prompt?.isInatOffered, false);
  assert.ok(prompt?.text.startsWith(KEY_ADDS_TEXT));
});

test('no key with iNaturalist hidden says there are no sightings and offers both ways to get them', () => {
  const prompt = sightingsKeyPrompt(false, false);
  assert.equal(prompt?.isInatOffered, true);
  assert.ok(prompt?.text.startsWith(NO_SIGHTINGS_TEXT));
  assert.ok(prompt?.text.includes(KEY_ADDS_TEXT));
});

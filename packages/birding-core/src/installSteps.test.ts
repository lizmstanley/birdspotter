import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appleInstallSteps } from './installSteps.ts';

const steps = appleInstallSteps('CBC Scout', 'Load your area again.');

test('reaches Share from the toolbar or from the ••• button by the address bar', () => {
  assert.match(steps[0] ?? '', /^Tap Share\./);
  assert.match(steps[0] ?? '', /if Share is not on the toolbar, tap ••• by the address bar, then Share/);
});

test('covers Chrome and other browsers', () => {
  assert.match(steps[0] ?? '', /In Chrome or another browser, Share is by the address bar or in the browser menu/);
});

test('finds Add to Home Screen behind View More, then keeps Open as Web App on', () => {
  assert.match(steps[1] ?? '', /View More/);
  assert.match(steps[2] ?? '', /^Tap Add to Home Screen\. If Open as Web App shows, leave it on\. Then tap Add\.$/);
});

test('ends by closing the tab and opening the app from the Home Screen, with the app note', () => {
  assert.equal(
    steps.at(-1),
    'Close this tab and open CBC Scout from the Home Screen. It keeps its own storage, apart from this browser. Load your area again.',
  );
});

test('names no iOS version', () => {
  assert.equal(steps.length, 4);
  for (const step of steps) assert.doesNotMatch(step, /iOS|iPadOS|\b\d{2}\b/);
});

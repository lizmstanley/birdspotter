import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStorage } from '@birdspotter/birding-core/testing/memoryStorage.ts';
import { decodeAreaLink } from '@birdspotter/cbc-manager/services/areaLink.ts';
import { AREA_HANDOFF_COOKIE, readAreaHandoff, renewAreaHandoff, settleAreaHandoff, writeAreaHandoff } from './areaHandoff.ts';
import { NO_SAVED_AREAS, withArea, writeSavedAreas, type SavedArea, type SavedCircle } from './savedAreas.ts';
import { areaPayload } from './testing/areaFixtures.ts';

const PATH = '/birdspotter/cbc/scout/';
const PAYLOAD = areaPayload();
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Version/18.1 Mobile/15E148 Safari/604.1';
const PIXEL = 'Mozilla/5.0 (Linux; Android 17; Pixel 8 Pro) AppleWebKit/537.36 Chrome/157.0.0.0 Mobile Safari/537.36';
const DESKTOP = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/157.0.0.0 Safari/537.36';
const CLEARED = `${AREA_HANDOFF_COOKIE}=; Max-Age=0; Path=${PATH}; Secure; SameSite=Lax`;
const CIRCLE: SavedCircle = {
  kind: 'circle',
  key: 'MNMI',
  circle: { code: 'MNMI', name: 'Minneapolis North', center: [-93.25, 44.95], countDate: null },
};

function savedArea(payload = PAYLOAD): SavedArea {
  return { kind: 'area', key: 'MNMI/12', payload, data: decodeAreaLink(PAYLOAD) };
}

/** Keeps cookies the way `document.cookie` does: one write per cookie, reads without attributes, `Max-Age=0` deletes. */
class FakeDocument {
  readonly writes: string[] = [];
  readonly #cookies = new Map([['other', '1']]);

  get cookie(): string {
    return [...this.#cookies].map(([name, value]) => `${name}=${value}`).join('; ');
  }

  set cookie(text: string) {
    this.writes.push(text);
    const [pair = '', ...attributes] = text.split('; ');
    const split = pair.indexOf('=');
    if (attributes.includes('Max-Age=0')) this.#cookies.delete(pair.slice(0, split));
    else this.#cookies.set(pair.slice(0, split), pair.slice(split + 1));
  }
}

function fakeWindow(userAgent: string, isInstalled: boolean, document = new FakeDocument()) {
  const win = {
    document,
    matchMedia: () => ({ matches: isInstalled }),
    navigator: { userAgent, maxTouchPoints: 5 },
  };
  return { win: win as unknown as Window, document };
}

test('an iPhone tab keeps the active area for 7 days, for this app folder only, and the installed app reads it', () => {
  const { win, document } = fakeWindow(IPHONE, false);
  writeAreaHandoff(win, PATH, savedArea());
  assert.deepEqual(document.writes, [`${AREA_HANDOFF_COOKIE}=${PAYLOAD}; Max-Age=604800; Path=${PATH}; Secure; SameSite=Lax`]);
  assert.equal(readAreaHandoff(fakeWindow(IPHONE, true, document).win), PAYLOAD);
});

test('Android, desktop, and the installed iPhone app never write the area to a cookie', () => {
  for (const [userAgent, isInstalled] of [[PIXEL, false], [DESKTOP, false], [PIXEL, true], [IPHONE, true]] as const) {
    const { win, document } = fakeWindow(userAgent, isInstalled);
    writeAreaHandoff(win, PATH, savedArea());
    renewAreaHandoff(win, PATH, null, savedArea());
    assert.deepEqual(document.writes, []);
  }
});

test('only the installed iPhone app reads or deletes the cookie', () => {
  const { win: tab, document } = fakeWindow(IPHONE, false);
  writeAreaHandoff(tab, PATH, savedArea());
  for (const other of [tab, fakeWindow(PIXEL, true, document).win]) {
    assert.equal(readAreaHandoff(other), null);
    settleAreaHandoff(other, PATH, true);
  }
  assert.equal(document.writes.length, 1);
});

test('the installed app deletes its copy once its areas are saved, and keeps it while they are not', () => {
  const { win: tab, document } = fakeWindow(IPHONE, false);
  writeAreaHandoff(tab, PATH, savedArea());
  const { win: app } = fakeWindow(IPHONE, true, document);
  settleAreaHandoff(app, PATH, false);
  assert.equal(readAreaHandoff(app), PAYLOAD);
  settleAreaHandoff(app, PATH, true);
  assert.equal(readAreaHandoff(app), null);
  assert.equal(document.writes.at(-1), CLEARED);
});

test('with no active area, or a found circle, the earlier area is cleared', () => {
  for (const active of [null, CIRCLE]) {
    const { win, document } = fakeWindow(IPHONE, false);
    writeAreaHandoff(win, PATH, savedArea());
    writeAreaHandoff(win, PATH, active);
    assert.equal(document.writes.at(-1), CLEARED);
    assert.equal(document.cookie, 'other=1');
  }
});

test('an area too large for a cookie clears the earlier one instead of leaving it', () => {
  const largest = 'A'.repeat(4096 - AREA_HANDOFF_COOKIE.length);
  const { win, document } = fakeWindow(IPHONE, false);
  writeAreaHandoff(win, PATH, savedArea(largest));
  assert.equal(readAreaHandoff(fakeWindow(IPHONE, true, document).win), largest);
  writeAreaHandoff(win, PATH, savedArea(`${largest}A`));
  assert.equal(document.writes.at(-1), CLEARED);
});

test('coming back to a tab renews its area while that area is still saved', () => {
  const storage = new MemoryStorage();
  writeSavedAreas(storage, withArea(NO_SAVED_AREAS, PAYLOAD, savedArea().data));
  const { win, document } = fakeWindow(IPHONE, false);
  renewAreaHandoff(win, PATH, storage, savedArea());
  assert.equal(document.writes.length, 1);
  storage.isBlocked = true;
  renewAreaHandoff(win, PATH, storage, savedArea());
  assert.equal(document.writes.length, 2);
});

test('coming back to an out-of-date tab leaves the cookie as another tab set it', () => {
  const { win, document } = fakeWindow(IPHONE, false);
  // The other tab removed this tab's area, then this tab has no area while the other holds one.
  renewAreaHandoff(win, PATH, new MemoryStorage(), savedArea());
  renewAreaHandoff(win, PATH, new MemoryStorage(), null);
  assert.deepEqual(document.writes, []);
});

test('coming back to a tab with an older link for an area leaves the newer one in the cookie', () => {
  const storage = new MemoryStorage();
  const newer = areaPayload({ note: 'Meet at the north gate' });
  writeSavedAreas(storage, withArea(NO_SAVED_AREAS, newer, decodeAreaLink(newer)));
  const { win, document } = fakeWindow(IPHONE, false);
  renewAreaHandoff(win, PATH, storage, savedArea());
  assert.deepEqual(document.writes, []);
});

test('blocked cookies read as no area', () => {
  const { win } = fakeWindow(IPHONE, true);
  Object.defineProperty(win.document, 'cookie', {
    get: () => {
      throw new DOMException('blocked', 'SecurityError');
    },
  });
  assert.equal(readAreaHandoff(win), null);
});

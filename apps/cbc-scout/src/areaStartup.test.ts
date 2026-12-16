import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeShortAreaLink } from '@birdspotter/cbc-manager/services/areaLink.ts';
import { DAMAGED_LINK_MESSAGE, LOADING_OUTLINE_NOTICE } from './areaLinkText.ts';
import {
  BROWSER_TAB_NOTICE,
  startSavedAreas,
  STORAGE_BLOCKED_MESSAGE,
  takeAreaLinkFromAddress,
  unreadableAreasMessage,
} from './areaStartup.ts';
import { AREAS_STORAGE_KEY, readSavedAreas } from './savedAreas.ts';
import { MemoryStorage } from '@birdspotter/birding-core/testing/memoryStorage.ts';
import { areaData, areaPayload, SCOUT_URL } from './testing/areaFixtures.ts';

const LINK = `${SCOUT_URL}#${areaPayload()}`;

test('an opening link is saved and made active, with no notice where the installed app shares storage', () => {
  const storage = new MemoryStorage();
  const startup = startSavedAreas(storage, LINK, false);
  assert.equal(startup.saved.activeKey, 'MNMI/12');
  assert.deepEqual(startup, {
    saved: startup.saved,
    isSavedListRead: true,
    isSaved: true,
    error: null,
    notice: null,
    pendingLink: null,
  });
  assert.equal(readSavedAreas(storage).saved.activeKey, 'MNMI/12');
});

const SHORT_PAYLOAD = encodeShortAreaLink(areaData({ areaCode: '9' }), 'Ab3_-xY9zQ0');

test('a short opening link is handed back to fetch, with a loading notice, and saves nothing yet', () => {
  const storage = new MemoryStorage();
  startSavedAreas(storage, LINK, false);
  const startup = startSavedAreas(storage, `${SCOUT_URL}#${SHORT_PAYLOAD}`, true);
  assert.equal(startup.pendingLink?.outlineCode, 'Ab3_-xY9zQ0');
  assert.equal(startup.pendingLink?.fields.areaCode, '9');
  assert.equal(startup.notice, LOADING_OUTLINE_NOTICE);
  assert.equal(startup.error, null);
  assert.deepEqual(readSavedAreas(storage).saved.areas.map((area) => area.key), ['MNMI/12']);
});

test('a short payload handed over changes nothing and says nothing', () => {
  const startup = startSavedAreas(new MemoryStorage(), null, false, SHORT_PAYLOAD);
  assert.equal(startup.saved.areas.length, 0);
  assert.equal(startup.error, null);
  assert.equal(startup.pendingLink, null);
});

test('an opening link in an iPhone or iPad browser tab says how the area gets to the Home Screen app', () => {
  const startup = startSavedAreas(new MemoryStorage(), LINK, true);
  assert.equal(startup.notice, BROWSER_TAB_NOTICE);
  assert.equal(startup.saved.areas.length, 1);
});

test('a damaged opening link reports the error and keeps saved areas', () => {
  const storage = new MemoryStorage();
  startSavedAreas(storage, LINK, false);
  const startup = startSavedAreas(storage, `${SCOUT_URL}#broken`, true);
  assert.equal(startup.error, DAMAGED_LINK_MESSAGE);
  assert.equal(startup.notice, null);
  assert.equal(startup.saved.areas.length, 1);
});

test('unreadable saved areas are reported once and removed from storage', () => {
  const storage = new MemoryStorage();
  storage.setItem(AREAS_STORAGE_KEY, JSON.stringify(['damaged']));
  assert.equal(startSavedAreas(storage, null, false).error, unreadableAreasMessage(1));
  assert.equal(storage.getItem(AREAS_STORAGE_KEY), '[]');
  assert.equal(startSavedAreas(storage, null, false).error, null);
});

test('blocked storage still loads the opening link for this session', () => {
  const storage = new MemoryStorage();
  storage.isBlocked = true;
  const startup = startSavedAreas(storage, LINK, false);
  assert.equal(startup.saved.activeKey, 'MNMI/12');
  assert.equal(startup.error, STORAGE_BLOCKED_MESSAGE);
});

test('unavailable storage says nothing until an area needs saving', () => {
  assert.equal(startSavedAreas(null, null, false).error, null);
  assert.equal(startSavedAreas(null, LINK, false).error, STORAGE_BLOCKED_MESSAGE);
  assert.equal(startSavedAreas(null, LINK, false).isSavedListRead, false);
});

function fakeWindow(href: string) {
  const url = new URL(href);
  const replacedUrls: string[] = [];
  const win = {
    location: { href, hash: url.hash, pathname: url.pathname, search: url.search },
    history: { state: null, replaceState: (_state: unknown, _title: string, next: string) => replacedUrls.push(next) },
  };
  return { win: win as unknown as Window, replacedUrls };
}

test('the opening link is taken and its area data removed from the address', () => {
  const href = `${SCOUT_URL}?from=mail#${areaPayload()}`;
  const { win, replacedUrls } = fakeWindow(href);
  assert.equal(takeAreaLinkFromAddress(win), href);
  assert.deepEqual(replacedUrls, ['/cbc/scout/?from=mail']);
});

test('an address with no area data is left alone', () => {
  for (const href of [SCOUT_URL, `${SCOUT_URL}#`]) {
    const { win, replacedUrls } = fakeWindow(href);
    assert.equal(takeAreaLinkFromAddress(win), null);
    assert.deepEqual(replacedUrls, []);
  }
});

test('circles stored with Audubon compiler fields are written again without them', () => {
  const storage = new MemoryStorage();
  const circle = { code: 'MNMI', name: 'Minneapolis North', center: [-93.25, 44.95], countDate: null };
  storage.setItem(AREAS_STORAGE_KEY, JSON.stringify([{ circle: { ...circle, compilerName: 'Sam', compilerEmail: 'sam@example.test' } }]));

  const startup = startSavedAreas(storage, null, false);

  assert.equal(startup.error, null);
  assert.deepEqual(JSON.parse(storage.getItem(AREAS_STORAGE_KEY) ?? ''), [{ circle }]);
});

const HANDED_OVER = areaPayload({ areaCode: '7' });

test('an area a browser tab handed over is saved and made active, with no message', () => {
  const storage = new MemoryStorage();
  const startup = startSavedAreas(storage, null, false, HANDED_OVER);
  assert.deepEqual(startup, {
    saved: startup.saved,
    isSavedListRead: true,
    isSaved: true,
    error: null,
    notice: null,
    pendingLink: null,
  });
  assert.equal(readSavedAreas(storage).saved.activeKey, 'MNMI/7');
});

test('the opening link stays the active area over one handed over, and both are saved', () => {
  const storage = new MemoryStorage();
  startSavedAreas(storage, LINK, false, HANDED_OVER);
  const { saved } = readSavedAreas(storage);
  assert.equal(saved.activeKey, 'MNMI/12');
  assert.deepEqual(saved.areas.map((area) => area.key), ['MNMI/7', 'MNMI/12']);
});

test('a handed-over area that cannot be read changes nothing and says nothing', () => {
  const startup = startSavedAreas(new MemoryStorage(), null, false, 'broken');
  assert.equal(startup.saved.areas.length, 0);
  assert.equal(startup.error, null);
  assert.equal(startup.isSaved, true);
});

test('a handed-over area the browser did not store loads for this session and is reported as not saved', () => {
  const storage = new MemoryStorage();
  storage.isBlocked = true;
  const startup = startSavedAreas(storage, null, false, HANDED_OVER);
  assert.equal(startup.saved.activeKey, 'MNMI/7');
  assert.equal(startup.isSaved, false);
});

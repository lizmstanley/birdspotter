import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import type { SetStateAction } from 'react';
import {
  Event as MapLibreEvent,
  type GeolocateControl,
  type GeolocateErrorEvent,
  type GeolocatePositionEvent,
} from 'maplibre-gl';
import { LOCATION_UNAVAILABLE } from './locationHelp.ts';
import type { BirdingApp } from './birdingApp.ts';
import {
  followLocationControl,
  followPersonAgain,
  keepLocationFields,
  NOT_TRACKING,
  offerLocationOnAppleMobile,
  stopFollowingPerson,
  takeOverLocationButton,
  type LiveLocation,
} from './locationTracking.ts';
import { MemoryStorage } from './testing/memoryStorage.ts';
import { FakeLocationControl } from './testing/fakeLocationControl.ts';

const APP: BirdingApp = { name: 'Test Birder', trackingStorageKey: 'test_tracking', settingsStorageKey: 'test_settings' };
const TRACKING_STORAGE_KEY = APP.trackingStorageKey;

interface FakeDocument {
  visibilityState: DocumentVisibilityState;
  listener: (() => void) | null;
}

const fakeDocument: FakeDocument = { visibilityState: 'visible', listener: null };

beforeEach(() => {
  fakeDocument.visibilityState = 'visible';
  fakeDocument.listener = null;
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: {
      get visibilityState() {
        return fakeDocument.visibilityState;
      },
      addEventListener: (_type: string, listener: () => void) => (fakeDocument.listener = listener),
      removeEventListener: () => (fakeDocument.listener = null),
    },
  });
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, 'document');
  for (const field of ['permissions', 'userAgent', 'maxTouchPoints', 'geolocation']) {
    Reflect.deleteProperty(globalThis.navigator, field);
  }
});

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
const IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15';
const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0 Mobile Safari/537.36';

function setNavigator(fields: { userAgent?: string; maxTouchPoints?: number; geolocation?: object; queryState?: string }) {
  const { queryState, ...own } = fields;
  for (const [field, value] of Object.entries(own)) {
    Object.defineProperty(globalThis.navigator, field, { configurable: true, value });
  }
  if (queryState === undefined) return;
  Object.defineProperty(globalThis.navigator, 'permissions', {
    configurable: true,
    value: { query: async () => ({ state: queryState }) },
  });
}

function follow(control: FakeLocationControl, storage: MemoryStorage | null = new MemoryStorage()) {
  let live = NOT_TRACKING;
  const setLive = (update: SetStateAction<LiveLocation>) => {
    live = typeof update === 'function' ? update(live) : update;
  };
  const stop = followLocationControl(control as unknown as GeolocateControl, storage, APP, setLive);
  return { current: () => live, stop };
}

function showPage(): void {
  fakeDocument.visibilityState = 'visible';
  fakeDocument.listener?.();
}

test('saves tracking as on when the person starts it, and reports each fix', () => {
  const control = new FakeLocationControl();
  const storage = new MemoryStorage();
  const tracked = follow(control, storage);
  control.trigger();
  control.locate(-93.25, 44.95);
  assert.equal(storage.getItem(TRACKING_STORAGE_KEY), 'on');
  assert.deepEqual(tracked.current(), { position: [-93.25, 44.95], isTracking: true, error: null });
});

test('restarts tracking on start when it was on last time', () => {
  const control = new FakeLocationControl();
  const storage = new MemoryStorage();
  storage.setItem(TRACKING_STORAGE_KEY, 'on');
  const tracked = follow(control, storage);
  assert.equal(control._watchState, 'WAITING_ACTIVE');
  assert.equal(tracked.current().isTracking, true);
});

test('does not toggle a watch that is already running when following again', () => {
  const control = new FakeLocationControl();
  const storage = new MemoryStorage();
  storage.setItem(TRACKING_STORAGE_KEY, 'on');
  follow(control, storage).stop();
  follow(control, storage);
  assert.equal(control.triggerCount, 1);
  assert.equal(control._watchState, 'WAITING_ACTIVE');
});

test('keeps tracking on and the last fix when the person pans away', () => {
  const control = new FakeLocationControl();
  const storage = new MemoryStorage();
  const tracked = follow(control, storage);
  control.trigger();
  control.locate(-93.25, 44.95);
  control.panAway();
  assert.equal(storage.getItem(TRACKING_STORAGE_KEY), 'on');
  assert.deepEqual(tracked.current().position, [-93.25, 44.95]);
});

test('clears tracking and the fix when the person turns it off', () => {
  const control = new FakeLocationControl();
  const storage = new MemoryStorage();
  const tracked = follow(control, storage);
  control.trigger();
  control.locate(-93.25, 44.95);
  control.trigger();
  assert.equal(storage.getItem(TRACKING_STORAGE_KEY), null);
  assert.deepEqual(tracked.current(), NOT_TRACKING);
});

test('shows how to allow location and stops restoring it when permission is denied', () => {
  const control = new FakeLocationControl();
  const storage = new MemoryStorage();
  const tracked = follow(control, storage);
  control.trigger();
  control.fail(1);
  assert.equal(storage.getItem(TRACKING_STORAGE_KEY), null);
  assert.equal(tracked.current().error?.text, 'Location is off.');
  showPage();
  assert.equal(control._watchState, 'OFF');
});

test('keeps the last fix and says it is still trying after a timeout', () => {
  const control = new FakeLocationControl();
  const tracked = follow(control);
  control.trigger();
  control.locate(-93.25, 44.95);
  control.fail(3);
  assert.equal(tracked.current().error, LOCATION_UNAVAILABLE);
  assert.deepEqual(tracked.current().position, [-93.25, 44.95]);
});

test('starts a fresh watch when the page is shown again after an error', () => {
  const control = new FakeLocationControl();
  follow(control);
  control.trigger();
  control.fail(3);
  showPage();
  assert.equal(control._watchState, 'WAITING_ACTIVE');
  assert.equal(control.triggerCount, 3);
});

test('leaves a working watch alone when the page is shown again', () => {
  const control = new FakeLocationControl();
  follow(control);
  control.trigger();
  control.locate(-93.25, 44.95);
  control.panAway();
  showPage();
  assert.equal(control._watchState, 'BACKGROUND');
  assert.equal(control.triggerCount, 1);
});

test('does not start tracking on show when the person never turned it on', () => {
  const control = new FakeLocationControl();
  follow(control);
  showPage();
  assert.equal(control.triggerCount, 0);
});

test('shows how to allow location on start when permission was denied before', async () => {
  Object.defineProperty(globalThis.navigator, 'permissions', {
    configurable: true,
    value: { query: async () => ({ state: 'denied' }) },
  });
  const tracked = follow(new FakeLocationControl());
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(tracked.current().error?.text, 'Location is off.');
});

test('leaves the line clear on start when permission is granted or not yet asked', async () => {
  for (const state of ['granted', 'prompt']) {
    Object.defineProperty(globalThis.navigator, 'permissions', {
      configurable: true,
      value: { query: async () => ({ state }) },
    });
    const tracked = follow(new FakeLocationControl());
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(tracked.current().error, null);
  }
});

test('ignores a denied permission answer that arrives after following stops', async () => {
  Object.defineProperty(globalThis.navigator, 'permissions', {
    configurable: true,
    value: { query: async () => ({ state: 'denied' }) },
  });
  const tracked = follow(new FakeLocationControl());
  tracked.stop();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(tracked.current().error, null);
});

test('shows how to allow location on start on Android when permission was denied before', async () => {
  setNavigator({ userAgent: ANDROID, maxTouchPoints: 5, queryState: 'denied' });
  const tracked = follow(new FakeLocationControl());
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(tracked.current().error?.text, 'Location is off.');
});

test('leaves the line clear on start on iPhone and iPad when the permissions query says denied', async () => {
  for (const device of [{ userAgent: IPHONE, maxTouchPoints: 5 }, { userAgent: IPAD, maxTouchPoints: 5 }]) {
    setNavigator({ ...device, queryState: 'denied' });
    const tracked = follow(new FakeLocationControl());
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(tracked.current().error, null, device.userAgent);
  }
});

test('shows how to allow location on iPhone once the browser reports permission denied', () => {
  setNavigator({ userAgent: IPHONE, maxTouchPoints: 5, queryState: 'denied' });
  const control = new FakeLocationControl();
  const tracked = follow(control);
  control.trigger();
  control.fail(1);
  assert.equal(tracked.current().error?.text, 'Location is off.');
  assert.match(tracked.current().error?.steps ?? '', /Safari Websites/);
});

test('finishes location setup as supported on iPhone and iPad whenever the browser can locate', () => {
  const cases = [
    { name: 'iPhone, query denied', device: { userAgent: IPHONE, maxTouchPoints: 5 }, supported: false, expected: true },
    { name: 'iPad, query denied', device: { userAgent: IPAD, maxTouchPoints: 5 }, supported: false, expected: true },
    { name: 'Mac, query denied', device: { userAgent: IPAD, maxTouchPoints: 0 }, supported: false, expected: false },
    { name: 'Android, query denied', device: { userAgent: ANDROID, maxTouchPoints: 5 }, supported: false, expected: false },
    { name: 'Android, supported', device: { userAgent: ANDROID, maxTouchPoints: 5 }, supported: true, expected: true },
  ];
  for (const { name, device, supported, expected } of cases) {
    setNavigator({ ...device, geolocation: {} });
    const finished: boolean[] = [];
    const control = { _finishSetupUI: (isSupported: boolean) => void finished.push(isSupported) };
    offerLocationOnAppleMobile(control as unknown as GeolocateControl);
    control._finishSetupUI(supported);
    assert.deepEqual(finished, [expected], name);
  }
});

test('leaves location setup unsupported on iPhone when the browser has no geolocation', () => {
  setNavigator({ userAgent: IPHONE, maxTouchPoints: 5 });
  const finished: boolean[] = [];
  const control = { _finishSetupUI: (isSupported: boolean) => void finished.push(isSupported) };
  offerLocationOnAppleMobile(control as unknown as GeolocateControl);
  control._finishSetupUI(false);
  assert.deepEqual(finished, [false]);
});

test('does not start tracking on show when the control was still setting up and the person never turned it on', () => {
  const control = new FakeLocationControl();
  control._watchState = undefined;
  follow(control);
  control._watchState = 'OFF';
  showPage();
  assert.equal(control.triggerCount, 0);
});

/** Holds each field as an enumerable getter on its prototype, as the browser's GeolocationPosition and its error do. */
function browserStyleObject(fields: Record<string, unknown>): object {
  const prototype = {};
  for (const [key, value] of Object.entries(fields)) {
    Object.defineProperty(prototype, key, { get: () => value, enumerable: true });
  }
  return Object.create(prototype);
}

test("MapLibre's location events keep the fields of the browser's position and error", () => {
  let located: GeolocatePositionEvent | undefined;
  let failed: GeolocateErrorEvent | undefined;
  // Each callback builds its event as MapLibre's control does.
  const control = {
    _onSuccess: (position: GeolocationPosition) => {
      located = new MapLibreEvent('geolocate', position) as unknown as GeolocatePositionEvent;
    },
    _onError: (error: GeolocationPositionError) => {
      failed = new MapLibreEvent('error', error) as unknown as GeolocateErrorEvent;
    },
  };
  keepLocationFields(control as unknown as GeolocateControl);
  const coords = { longitude: -71.1, latitude: 42.3, accuracy: 8 };
  control._onSuccess(browserStyleObject({ coords, timestamp: 1234 }) as GeolocationPosition);
  control._onError(browserStyleObject({ code: 1, message: 'denied' }) as GeolocationPositionError);
  assert.deepEqual([located?.coords, located?.timestamp, failed?.code, failed?.message], [coords, 1234, 1, 'denied']);
});

test('follows the person again after they panned away', () => {
  const control = new FakeLocationControl();
  control.trigger();
  control.locate(-93.25, 44.95);
  control.panAway();
  followPersonAgain(control as unknown as GeolocateControl);
  assert.equal(control._watchState, 'ACTIVE_LOCK');
});

test('leaves location off and a followed person alone when asked to follow again', () => {
  const off = new FakeLocationControl();
  followPersonAgain(off as unknown as GeolocateControl);
  assert.equal(off._watchState, 'OFF');

  const following = new FakeLocationControl();
  following.trigger();
  following.locate(-93.25, 44.95);
  followPersonAgain(following as unknown as GeolocateControl);
  assert.equal(following._watchState, 'ACTIVE_LOCK');
});

test('a first fix after the map stopped following while location started moves only the dot', () => {
  const control = new FakeLocationControl();
  control.trigger();
  stopFollowingPerson(control as unknown as GeolocateControl);
  control.locate(-93.25, 44.95);
  assert.equal(control._watchState, 'BACKGROUND');
  assert.ok(control.buttonClasses.has('maplibregl-ctrl-geolocate-background'));
});

test('a fix after the map stopped following past a location error moves only the dot', () => {
  const control = new FakeLocationControl();
  control.trigger();
  control.fail(3);
  stopFollowingPerson(control as unknown as GeolocateControl);
  assert.ok(control.buttonClasses.has('maplibregl-ctrl-geolocate-background-error'));
  control.locate(-93.25, 44.95);
  assert.equal(control._watchState, 'BACKGROUND');
});

test('the map stops following a person it follows', () => {
  const control = new FakeLocationControl();
  control.trigger();
  control.locate(-93.25, 44.95);
  stopFollowingPerson(control as unknown as GeolocateControl);
  assert.equal(control._watchState, 'BACKGROUND');
});

test('stopping following leaves location off', () => {
  const control = new FakeLocationControl();
  stopFollowingPerson(control as unknown as GeolocateControl);
  assert.equal(control._watchState, 'OFF');
});

function tapButton(control: FakeLocationControl): void {
  control._container.clickChild(() => control.trigger());
}

function controlWithButton(): FakeLocationControl {
  const control = new FakeLocationControl();
  takeOverLocationButton(control as unknown as GeolocateControl);
  return control;
}

test('a tap on the location button turns location on when it is off', () => {
  const control = controlWithButton();
  tapButton(control);
  assert.equal(control._watchState, 'WAITING_ACTIVE');
});

test('a tap while the map follows the person centers on the latest fix and keeps location on', () => {
  const control = controlWithButton();
  const storage = new MemoryStorage();
  const tracked = follow(control, storage);
  tapButton(control);
  control.locate(-93.25, 44.95);
  control.locate(-93.26, 44.96);
  tapButton(control);
  assert.equal(control._watchState, 'ACTIVE_LOCK');
  assert.deepEqual(
    control.cameraMoves.map((position) => [position.coords.longitude, position.coords.latitude]),
    [[-93.26, 44.96]]
  );
  assert.equal(storage.getItem(TRACKING_STORAGE_KEY), 'on');
  assert.equal(tracked.current().isTracking, true);
});

test('a tap after the person panned away follows them again', () => {
  const control = controlWithButton();
  tapButton(control);
  control.locate(-93.25, 44.95);
  control.panAway();
  tapButton(control);
  assert.equal(control._watchState, 'ACTIVE_LOCK');
});

test('a tap while location is starting leaves it starting', () => {
  const control = controlWithButton();
  tapButton(control);
  tapButton(control);
  assert.equal(control._watchState, 'WAITING_ACTIVE');
  assert.equal(control.triggerCount, 1);
});

test('a tap after a location error starts a fresh watch', () => {
  const control = controlWithButton();
  const tracked = follow(control);
  tapButton(control);
  control.locate(-93.25, 44.95);
  control.fail(3);
  tapButton(control);
  assert.equal(control._watchState, 'WAITING_ACTIVE');
  assert.equal(tracked.current().isTracking, true);
});

test('a tap before the control finishes setting up does nothing', () => {
  const control = controlWithButton();
  control._watchState = undefined;
  tapButton(control);
  assert.equal(control.triggerCount, 0);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { GeolocateControl } from 'maplibre-gl';
import { FakeLocationControl } from '@birdspotter/birding-core/testing/fakeLocationControl.ts';
import { startTracking } from '@birdspotter/birding-core/locationTracking.ts';
import { holdCamera } from './stillCamera.ts';

function followFix(control: FakeLocationControl, lng: number): void {
  control.locate(lng, 45);
  if (control._watchState === 'ACTIVE_LOCK' && control._lastKnownPosition) {
    control._updateCamera(control._lastKnownPosition);
  }
}

test('keeps the camera still through a restarted watch, then follows again once released', () => {
  const control = new FakeLocationControl();
  const release = holdCamera(control as unknown as GeolocateControl);
  startTracking(control as unknown as GeolocateControl);
  followFix(control, -93.1);
  control.trigger();
  startTracking(control as unknown as GeolocateControl);
  followFix(control, -93.2);
  const movesWhileHeld = control.cameraMoves.length;
  release();
  followFix(control, -93.3);
  assert.deepEqual(
    [movesWhileHeld, control.cameraMoves.map((position) => position.coords.longitude)],
    [0, [-93.3]]
  );
});

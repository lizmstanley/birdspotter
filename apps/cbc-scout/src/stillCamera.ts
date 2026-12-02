import type { GeolocateControl } from 'maplibre-gl';

/**
 * Keeps the map from moving to each location fix while the control's watch, and the recording and edge cue it feeds,
 * keep running. MapLibre has no public call for this. It moves the camera on a fix only through `_updateCamera`, and
 * every start of the watch follows again, so replacing that holds across restarts where one switch to its background
 * state would not.
 * @returns a function that lets the map follow fixes again
 */
export function holdCamera(control: GeolocateControl): () => void {
  const follow = control._updateCamera;
  control._updateCamera = () => undefined;
  return () => {
    control._updateCamera = follow;
  };
}

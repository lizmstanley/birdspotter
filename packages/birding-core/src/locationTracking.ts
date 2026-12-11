import type { Dispatch, SetStateAction } from 'react';
import type { GeolocateControl, GeolocateErrorEvent, GeolocatePositionEvent } from 'maplibre-gl';
import type { BirdingApp } from './birdingApp.ts';
import { isAppleMobile } from './installOffer.ts';
import { LOCATION_UNAVAILABLE, locationDeniedProblem, type LocationProblem } from './locationHelp.ts';
import type { KeyValueStorage } from './storage.ts';

const TRACKING_ON = 'on';
const PERMISSION_DENIED = 1;

export interface LiveLocation {
  /** [longitude, latitude] of the latest fix, or null before the first one */
  readonly position: readonly [number, number] | null;
  readonly isTracking: boolean;
  readonly error: LocationProblem | null;
}

export const NOT_TRACKING: LiveLocation = { position: null, isTracking: false, error: null };

type WatchState = GeolocateControl['_watchState'];

/** States with no working location watch; the error states come from a timeout or lost signal. */
const STOPPED_STATES: ReadonlySet<WatchState> = new Set(['OFF', 'ACTIVE_ERROR', 'BACKGROUND_ERROR']);

function readTrackingFlag(storage: KeyValueStorage | null, storageKey: string): boolean {
  try {
    return storage?.getItem(storageKey) === TRACKING_ON;
  } catch {
    return false;
  }
}

function writeTrackingFlag(storage: KeyValueStorage | null, storageKey: string, isOn: boolean): void {
  try {
    if (isOn) storage?.setItem(storageKey, TRACKING_ON);
    else storage?.removeItem(storageKey);
  } catch {
    // Blocked storage: tracking works now and is not restored on the next start.
  }
}

/**
 * Hands the control copies of the browser's position and error that hold their fields as own properties, so its
 * `geolocate` and `error` events carry them. MapLibre copies only own fields onto an event, and the browser keeps these
 * on the prototype. Remove once MapLibre copies prototype fields again.
 * @param control a control that has not started a location watch
 */
export function keepLocationFields(control: GeolocateControl): void {
  const onSuccess = control._onSuccess;
  const onError = control._onError;
  control._onSuccess = (position) =>
    onSuccess({ coords: position.coords, timestamp: position.timestamp, toJSON: () => position.toJSON() });
  control._onError = (error) =>
    onError({
      code: error.code,
      message: error.message,
      PERMISSION_DENIED: error.PERMISSION_DENIED,
      POSITION_UNAVAILABLE: error.POSITION_UNAVAILABLE,
      TIMEOUT: error.TIMEOUT,
    });
}

/** On iPhone and iPad an installed app's permissions query answers denied before the person was ever asked. */
function isPermissionQueryUntrusted(): boolean {
  return isAppleMobile(navigator.userAgent, navigator.maxTouchPoints);
}

/**
 * Keeps the location button usable on iPhone and iPad when the browser can locate. MapLibre disables the button for
 * good when the permissions query says denied, so a tap never starts a watch and iOS never shows its prompt.
 * @param control a control not yet added to a map
 */
export function offerLocationOnAppleMobile(control: GeolocateControl): void {
  const finishSetup = control._finishSetupUI;
  control._finishSetupUI = (supported) =>
    finishSetup(supported || (isPermissionQueryUntrusted() && navigator.geolocation !== undefined));
}

/** Starts the control's location watch unless one is running or the control is still setting up. */
export function startTracking(control: GeolocateControl): void {
  const state = control._watchState;
  if (state === undefined || !STOPPED_STATES.has(state)) return;
  // From an error state the first press turns tracking off; the next starts a fresh watch.
  if (state !== 'OFF') control.trigger();
  control.trigger();
}

/** Centers the map on the person and follows them again when they panned away; leaves location off when it is off. */
export function followPersonAgain(control: GeolocateControl): void {
  if (control._watchState === 'BACKGROUND') control.trigger();
}

/**
 * Stops the map following the person, as a hand pan does, so a later fix moves only the dot. MapLibre does that
 * itself for a move while it follows, but not while it waits for the first fix or after an error.
 */
export function stopFollowingPerson(control: GeolocateControl): void {
  const state = control._watchState;
  const classes = control._geolocateButton.classList;
  if (state === 'WAITING_ACTIVE' || state === 'ACTIVE_LOCK') {
    control._watchState = 'BACKGROUND';
    classes.remove('maplibregl-ctrl-geolocate-active');
    classes.add('maplibregl-ctrl-geolocate-background');
  } else if (state === 'ACTIVE_ERROR') {
    control._watchState = 'BACKGROUND_ERROR';
    classes.remove('maplibregl-ctrl-geolocate-active-error');
    classes.add('maplibregl-ctrl-geolocate-background-error');
  }
}

/** Brings the map to the person: centers on them and follows, or starts location when it is off or failed. Never turns it off. */
function bringMapToPerson(control: GeolocateControl): void {
  const state = control._watchState;
  const lastPosition: GeolocationPosition | undefined = control._lastKnownPosition;
  if (state === 'BACKGROUND') followPersonAgain(control);
  else if (state === 'ACTIVE_LOCK' && lastPosition) control._updateCamera(lastPosition);
  else startTracking(control);
}

/**
 * Makes a tap on the location button bring the map to the person, in place of MapLibre's tap, which turns location
 * off while the map follows them.
 * @param control a control already added to the map
 */
export function takeOverLocationButton(control: GeolocateControl): void {
  // A capture listener on the button's container runs before the button's own listener, so it can stop it.
  control._container.addEventListener(
    'click',
    (event) => {
      event.stopPropagation();
      bringMapToPerson(control);
    },
    { capture: true }
  );
}

/**
 * Follows the control's location watch, restores tracking on start, and restarts a stopped watch when the page is shown again.
 * @param control a control already added to the map
 * @returns a function that stops following
 */
export function followLocationControl(
  control: GeolocateControl,
  storage: KeyValueStorage | null,
  app: BirdingApp,
  setLive: Dispatch<SetStateAction<LiveLocation>>
): () => void {
  const denied = (): LocationProblem => locationDeniedProblem(app.name, navigator.userAgent, navigator.maxTouchPoints);
  // MapLibre has no public getter for the tracking state. It is undefined until the control's setup finishes.
  const watchState = (): WatchState | undefined => control._watchState;
  const startState = watchState();
  let wantsTracking = startState !== undefined && !STOPPED_STATES.has(startState);
  let isFollowing = true;

  function setWantsTracking(isOn: boolean): void {
    wantsTracking = isOn;
    writeTrackingFlag(storage, app.trackingStorageKey, isOn);
  }

  function handleStart(): void {
    setWantsTracking(true);
    setLive((current) => ({ ...current, isTracking: true }));
  }

  function handleEnd(): void {
    // MapLibre also fires this when the person pans away; the dot and its updates stay on then.
    if (watchState() === 'BACKGROUND') return;
    setWantsTracking(false);
    setLive(NOT_TRACKING);
  }

  function handleLocation(position: GeolocatePositionEvent): void {
    setLive({ position: [position.coords.longitude, position.coords.latitude], isTracking: true, error: null });
  }

  function handleError(error: GeolocateErrorEvent): void {
    if (error.code !== PERMISSION_DENIED) {
      setLive((current) => ({ ...current, error: LOCATION_UNAVAILABLE }));
      return;
    }
    // Cleared so a reopen does not ask again for a permission the person refused.
    setWantsTracking(false);
    setLive({ ...NOT_TRACKING, error: denied() });
  }

  function restartIfStopped(): void {
    if (document.visibilityState !== 'visible' || !wantsTracking) return;
    startTracking(control);
  }

  control.on('trackuserlocationstart', handleStart);
  control.on('trackuserlocationend', handleEnd);
  control.on('geolocate', handleLocation);
  control.on('error', handleError);
  document.addEventListener('visibilitychange', restartIfStopped);
  if (!wantsTracking && readTrackingFlag(storage, app.trackingStorageKey)) control.trigger();
  // A permission denied earlier disables the location button with no error event, so the help would not show again.
  // Where the query cannot be trusted, a denial shows through the error event once the person taps the button.
  if (!isPermissionQueryUntrusted()) {
    navigator.permissions
      ?.query({ name: 'geolocation' })
      .then((status) => {
        if (isFollowing && status.state === 'denied') setLive({ ...NOT_TRACKING, error: denied() });
      })
      .catch(() => {
        // A browser that rejects this query shows a denial through the error event too.
      });
  }

  return () => {
    isFollowing = false;
    control.off('trackuserlocationstart', handleStart);
    control.off('trackuserlocationend', handleEnd);
    control.off('geolocate', handleLocation);
    control.off('error', handleError);
    document.removeEventListener('visibilitychange', restartIfStopped);
  };
}

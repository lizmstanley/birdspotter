import type { GeolocateControl } from 'maplibre-gl';

export type FirstFixOutcome = 'found' | 'failed';

/**
 * Waits for the control's next fix, and calls `onEnd` once with how the wait ended.
 * @param control a control whose location watch was just started
 * @returns a function that stops waiting without calling `onEnd`
 */
export function waitForFirstFix(control: GeolocateControl, onEnd: (outcome: FirstFixOutcome) => void): () => void {
  function stop(): void {
    control.off('geolocate', handleFix);
    control.off('error', handleError);
    control.off('trackuserlocationend', handleEnd);
  }

  function end(outcome: FirstFixOutcome): void {
    stop();
    onEnd(outcome);
  }

  function handleFix(): void {
    end('found');
  }

  // Read from the event, not the app's location error: a refusal given before the tap leaves that text unchanged.
  function handleError(): void {
    end('failed');
  }

  function handleEnd(): void {
    // MapLibre also fires this when the person pans away; the watch keeps running then.
    if (control._watchState === 'BACKGROUND') return;
    end('failed');
  }

  control.on('geolocate', handleFix);
  control.on('error', handleError);
  control.on('trackuserlocationend', handleEnd);
  return stop;
}

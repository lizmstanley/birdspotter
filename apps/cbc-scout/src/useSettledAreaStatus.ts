import { useEffect, useRef, useState } from 'react';
import type { Feature, Polygon } from 'geojson';
import type { GeolocateControl } from 'maplibre-gl';
import type { AreaLinkData } from '@birdspotter/cbc-manager/services/areaLink.ts';
import { outsideArrival, type AreaStatus, type OutsideArrival } from './areaStatus.ts';
import { createEdgeCuePlayer, type EdgeCuePlayer } from './edgeCue.ts';
import { followSettledStatus } from './settledStatus.ts';

interface SettledAreaStatusOptions {
  readonly control: GeolocateControl | null;
  readonly area: AreaLinkData | null;
  /** The circle polygon drawn on the map */
  readonly circle: Feature<Polygon> | null;
  readonly isTracking: boolean;
  readonly isCueOn: boolean;
  /** Called when the settled status comes to be outside the area, with the time of the first fix of that run. */
  readonly onOutside: (since: number, arrival: OutsideArrival) => void;
}

/**
 * Settles the counter's area status from the location watch and cues each change once it holds. It starts over when
 * the area changes or tracking stops, so the first fix after either gives no cue.
 * @returns the settled status, or null before the first fix good enough to trust
 */
export function useSettledAreaStatus({
  control,
  area,
  circle,
  isTracking,
  isCueOn,
  onOutside,
}: SettledAreaStatusOptions): AreaStatus | null {
  const [settled, setSettled] = useState<AreaStatus | null>(null);
  const playerRef = useRef<EdgeCuePlayer | null>(null);
  const onOutsideRef = useRef(onOutside);

  useEffect(() => {
    onOutsideRef.current = onOutside;
  }, [onOutside]);

  useEffect(() => {
    if (!isCueOn) return;
    const player = createEdgeCuePlayer();
    playerRef.current = player;
    return () => {
      player.close();
      playerRef.current = null;
    };
  }, [isCueOn]);

  useEffect(() => {
    if (!control || !area || !circle || !isTracking) return;
    let previous: AreaStatus | null = null;
    function handleSettle(status: AreaStatus, since: number): void {
      const arrival = outsideArrival(previous, status);
      if (arrival) onOutsideRef.current(since, arrival);
      previous = status;
      setSettled(status);
    }
    const stop = followSettledStatus(control, area, circle, handleSettle, (crossing) => playerRef.current?.play(crossing));
    return () => {
      stop();
      setSettled(null);
    };
  }, [control, area, circle, isTracking]);

  return settled;
}

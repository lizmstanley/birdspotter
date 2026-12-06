import type { Feature, Polygon } from 'geojson';
import type { LocationProblem } from '@birdspotter/birding-core/locationHelp.ts';
import type { LiveLocation } from '@birdspotter/birding-core/locationTracking.ts';
import type { AreaLinkData } from '@birdspotter/cbc-manager/services/areaLink.ts';
import { areaStatusAt, areaStatusText, isInsideStatus, type AreaStatus } from './areaStatus.ts';

export type LocationLine =
  | { readonly text: string; readonly tone: 'inside' | 'outside' | 'waiting' }
  | { readonly problem: LocationProblem; readonly tone: 'error' };

function statusLine(status: AreaStatus): LocationLine {
  return { text: areaStatusText(status), tone: isInsideStatus(status) ? 'inside' : 'outside' };
}

/** @returns the line under the top bar that says where the counter stands, or null when there is nothing to say */
export function locationLine(
  live: LiveLocation,
  area: AreaLinkData | null,
  circle: Feature<Polygon> | null,
  settled: AreaStatus | null
): LocationLine | null {
  if (live.error) return { problem: live.error, tone: 'error' };
  if (!area || !circle || !live.isTracking) return null;
  if (settled) return statusLine(settled);
  if (!live.position) return { text: 'Finding your location…', tone: 'waiting' };
  // Until a fix is good enough to settle on, the line shows the latest one.
  const [lng, lat] = live.position;
  return statusLine(areaStatusAt(area, circle, lng, lat));
}

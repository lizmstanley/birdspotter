import type { FeatureCollection, Polygon } from 'geojson';
import type { ListedCircle } from '@birdspotter/birding-core/audubonCircleList.ts';
import { buildCirclePolygon } from '@birdspotter/birding-core/ebird.ts';
import { distanceMiles, type LngLat } from '@birdspotter/birding-core/nearby.ts';
import { CBC_CIRCLE_RADIUS_MILES } from '../../services/cbcCircle.ts';
import type { CircleOrigin } from './types.ts';

export const NEARBY_CIRCLES_MIN_ZOOM = 8;
export const NEARBY_SCOUT_RADIUS_MILES = 40;
export const SELF_EXCLUSION_TOLERANCE_MILES = 0.05;
export const MAX_OVERLAY_CIRCLES = 60;

export interface ViewportWindow {
  readonly center: LngLat;
  readonly radiusMiles: number;
  readonly zoom: number;
}

export interface NearbyCirclesQuery {
  readonly scoutCenter: LngLat | null;
  readonly audubonOrigin: CircleOrigin | null;
  readonly viewport: ViewportWindow | null;
  readonly circleRadiusMiles?: number;
  readonly scoutRadiusMiles?: number;
  readonly maxCircles?: number;
}

export interface NearbyAudubonCircle {
  readonly circle: ListedCircle;
  readonly distanceMiles: number | null;
  readonly isOverlapping: boolean;
}

export function nearbyCircleLabelText(circle: Pick<ListedCircle, 'code' | 'name'>): string {
  return circle.name === circle.code ? circle.code : `${circle.name} (${circle.code})`;
}

/**
 * Selects existing Audubon circles near the scouting center or visible in a zoomed-in viewport,
 * flags those whose 15-mile circle overlaps the scouting circle, and excludes the starting Audubon
 * circle only while the pin remains at its origin.
 */
export function selectNearbyAudubonCircles(
  circles: readonly ListedCircle[],
  {
    scoutCenter,
    audubonOrigin,
    viewport,
    circleRadiusMiles = CBC_CIRCLE_RADIUS_MILES,
    scoutRadiusMiles = NEARBY_SCOUT_RADIUS_MILES,
    maxCircles = MAX_OVERLAY_CIRCLES,
  }: NearbyCirclesQuery
): NearbyAudubonCircle[] {
  const hasViewport = viewport !== null && viewport.zoom >= NEARBY_CIRCLES_MIN_ZOOM;
  if (scoutCenter === null && !hasViewport) return [];

  const isAtAudubonOrigin =
    scoutCenter !== null &&
    audubonOrigin !== null &&
    distanceMiles(scoutCenter, [audubonOrigin.lng, audubonOrigin.lat]) <= SELF_EXCLUSION_TOLERANCE_MILES;
  const excludedCode = isAtAudubonOrigin ? audubonOrigin.code : null;
  const overlapThreshold = circleRadiusMiles * 2;
  const viewportMaxDistance = hasViewport ? viewport.radiusMiles + circleRadiusMiles : 0;

  const matches: Array<{ item: NearbyAudubonCircle; sortDistance: number }> = [];
  for (const circle of circles) {
    if (excludedCode !== null && circle.code === excludedCode) continue;
    const resolved =
      audubonOrigin !== null && circle.code === audubonOrigin.code
        ? { ...circle, lat: audubonOrigin.lat, lng: audubonOrigin.lng }
        : circle;
    const point: LngLat = [resolved.lng, resolved.lat];
    const scoutDistance = scoutCenter ? distanceMiles(scoutCenter, point) : null;
    const isNearScout = scoutDistance !== null && scoutDistance <= scoutRadiusMiles;
    const viewDistance = hasViewport ? distanceMiles(viewport.center, point) : null;
    const isInViewport = viewDistance !== null && viewDistance <= viewportMaxDistance;
    if (!isNearScout && !isInViewport) continue;

    const isOverlapping = scoutDistance !== null && scoutDistance < overlapThreshold;
    const sortDistance = Math.min(scoutDistance ?? Infinity, viewDistance ?? Infinity);
    matches.push({
      item: { circle: resolved, distanceMiles: scoutDistance, isOverlapping },
      sortDistance,
    });
  }

  matches.sort(
    (a, b) =>
      Number(b.item.isOverlapping) - Number(a.item.isOverlapping) ||
      a.sortDistance - b.sortDistance ||
      a.item.circle.code.localeCompare(b.item.circle.code)
  );
  return matches.slice(0, maxCircles).map(({ item }) => item);
}

export function buildNearbyCircleFeatures(
  nearby: readonly NearbyAudubonCircle[],
  radiusMiles: number = CBC_CIRCLE_RADIUS_MILES,
  polygonFor: (circle: ListedCircle) => Polygon = (circle) =>
    buildCirclePolygon(circle.lng, circle.lat, radiusMiles).geometry
): FeatureCollection<Polygon> {
  return {
    type: 'FeatureCollection',
    features: nearby.map(({ circle, isOverlapping }) => ({
      type: 'Feature',
      properties: {
        code: circle.code,
        name: circle.name,
        state: circle.state,
        isOverlapping,
      },
      geometry: polygonFor(circle),
    })),
  };
}

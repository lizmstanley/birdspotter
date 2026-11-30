import { booleanPointInPolygon } from '@turf/boolean-point-in-polygon';
import type { Feature, MultiPolygon, Polygon } from 'geojson';
import { buildCirclePolygon } from '@birdspotter/birding-core/ebird.ts';
import { distanceMiles, type CloserLook, type LngLat, type NearbyQuery, type RegionTest } from '@birdspotter/birding-core/nearby.ts';
import type { NearbyData } from '@birdspotter/birding-core/useNearbyData.ts';
import type { AreaLinkData } from '@birdspotter/cbc-manager/services/areaLink.ts';
import { CBC_CIRCLE_RADIUS_MILES } from '@birdspotter/cbc-manager/services/cbcCircle.ts';

export function countCircle(area: AreaLinkData): Feature<Polygon> {
  const [lng, lat] = area.circleCenter;
  return buildCirclePolygon(lng, lat, CBC_CIRCLE_RADIUS_MILES);
}

/** The whole count circle, so every place in the area is listed wherever the person stands. */
export function countCircleQuery(area: AreaLinkData): NearbyQuery {
  return { center: area.circleCenter, radiusMiles: CBC_CIRCLE_RADIUS_MILES };
}

/** @returns the middle of the outline's bounding box, and the distance from it to the outline's farthest point */
export function areaCoveringQuery(outline: Polygon | MultiPolygon): NearbyQuery {
  const polygons = outline.type === 'Polygon' ? [outline.coordinates] : outline.coordinates;
  const points = polygons.flat(2);
  const lngs = points.map(([lng]) => lng);
  const lats = points.map(([, lat]) => lat);
  const center: LngLat = [(Math.min(...lngs) + Math.max(...lngs)) / 2, (Math.min(...lats) + Math.max(...lats)) / 2];
  const radiusMiles = Math.max(...points.map(([lng, lat]) => distanceMiles(center, [lng, lat])));
  return { center, radiusMiles };
}

/**
 * A search just covering the area, so a newer report elsewhere in the circle does not hide one from the area.
 * @returns null for a line outline, whose places are grouped against the whole circle
 */
export function areaCloserLook(area: AreaLinkData, isInArea: RegionTest): CloserLook | null {
  if (area.outline.type === 'LineString') return null;
  return { query: areaCoveringQuery(area.outline), isInside: isInArea };
}

/**
 * Tests whether a place counts as in the person's area. A line outline has no inside, so the circle stands in for it.
 * @param circle the circle polygon drawn on the map
 */
export function isInAreaTest(area: AreaLinkData, circle: Feature<Polygon>): RegionTest {
  const region = area.outline.type === 'LineString' ? circle : area.outline;
  return (place) => booleanPointInPolygon([place.lng, place.lat], region);
}

export type NearbyLists = Pick<NearbyData, 'regular' | 'notable' | 'hotspots' | 'fetchSpeciesPlaces'>;

/** The lists kept to the area, including the places fetched for one species. */
export function inAreaOnly(
  { regular, notable, hotspots, fetchSpeciesPlaces }: NearbyLists,
  isInArea: RegionTest
): NearbyLists {
  return {
    regular: regular.filter(isInArea),
    notable: notable.filter(isInArea),
    hotspots: hotspots.filter(isInArea),
    fetchSpeciesPlaces:
      fetchSpeciesPlaces &&
      ((speciesCode) =>
        fetchSpeciesPlaces(speciesCode).then((places) => ({ ...places, items: places.items.filter(isInArea) }))),
  };
}

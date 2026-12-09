import { fromMiles, type DistanceUnit } from './distanceUnit.ts';

/** [longitude, latitude] */
export type LngLat = readonly [number, number];

export interface Place {
  readonly lat: number;
  readonly lng: number;
}

/** Tests whether a place is in the region the app lists first. */
export type RegionTest = (place: Place) => boolean;

export interface NearbyRow<T extends Place> {
  readonly item: T;
  /** Null when there is no point to measure from. */
  readonly miles: number | null;
  /** Which way the place lies from the point rows are measured from, or null when there is none or it is too close for one to mean anything. */
  readonly direction: CompassPoint | null;
  readonly isInRegion: boolean;
}

export type CompassPoint = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW';

export interface Sighting extends Place {
  readonly speciesCode: string;
}

export interface SightingGroups<T extends Sighting> {
  readonly notable: readonly NearbyRow<T>[];
  readonly regular: readonly NearbyRow<T>[];
}

export interface NearbyQuery {
  readonly center: LngLat;
  readonly radiusMiles: number;
}

/**
 * A smaller search inside the main one. eBird keeps one report per species over a whole search, so a newer report
 * elsewhere hides one from the place the app cares about most.
 */
export interface CloserLook {
  readonly query: NearbyQuery;
  /** Which reports and hotspots count as inside. Reports from the query outside it are dropped. */
  readonly isInside: RegionTest;
}

/** The default search radius around the person, in miles. */
export const NEARBY_RADIUS_MILES = 7.5;

const EARTH_RADIUS_MILES = 3958.8;
const WHOLE_UNITS_FROM = 10;
// Closer than this, GPS error can put the person on either side of the place.
const DIRECTION_MIN_MILES = 0.1;
const COMPASS_POINTS: readonly CompassPoint[] = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const DEGREES_PER_POINT = 360 / COMPASS_POINTS.length;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/** Great-circle distance by the haversine formula. */
export function distanceMiles([fromLng, fromLat]: LngLat, [toLng, toLat]: LngLat): number {
  const dLat = toRadians(toLat - fromLat);
  const dLng = toRadians(toLng - fromLng);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRadians(fromLat)) * Math.cos(toRadians(toLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_MILES * Math.asin(Math.sqrt(a));
}

/** @returns the initial great-circle bearing, in degrees clockwise from north, from 0 up to 360 */
export function bearingDegrees([fromLng, fromLat]: LngLat, [toLng, toLat]: LngLat): number {
  const fromPhi = toRadians(fromLat);
  const toPhi = toRadians(toLat);
  const dLng = toRadians(toLng - fromLng);
  const y = Math.sin(dLng) * Math.cos(toPhi);
  const x = Math.cos(fromPhi) * Math.sin(toPhi) - Math.sin(fromPhi) * Math.cos(toPhi) * Math.cos(dLng);
  const degrees = (Math.atan2(y, x) * 180) / Math.PI;
  return (degrees + 360) % 360;
}

export function compassPoint(bearing: number): CompassPoint {
  return COMPASS_POINTS[Math.round(bearing / DEGREES_PER_POINT) % COMPASS_POINTS.length];
}

export function directionTo(from: LngLat, to: LngLat, miles: number): CompassPoint | null {
  if (miles < DIRECTION_MIN_MILES) return null;
  return compassPoint(bearingDegrees(from, to));
}

export function formatDistance(miles: number, unit: DistanceUnit): string {
  const distance = fromMiles(miles, unit);
  const tenths = distance.toFixed(1);
  if (Number(tenths) >= WHOLE_UNITS_FROM) return `${Math.round(distance)} ${unit}`;
  return `${tenths} ${unit}`;
}

/** @returns how far and which way the place lies from the position, or neither with no position */
export function measureFrom(position: LngLat | null, place: Place): Pick<NearbyRow<Place>, 'miles' | 'direction'> {
  if (!position) return { miles: null, direction: null };
  const placeAt: LngLat = [place.lng, place.lat];
  const miles = distanceMiles(position, placeAt);
  return { miles, direction: directionTo(position, placeAt, miles) };
}

/**
 * @param position the point rows are measured from, or null to measure nothing
 * @returns places in the region first, then the rest, each group nearest first, or in the order given with no position
 */
export function sortNearby<T extends Place>(
  items: readonly T[],
  position: LngLat | null,
  isInRegion: RegionTest | null
): NearbyRow<T>[] {
  const rows = items.map((item) => ({ item, ...measureFrom(position, item), isInRegion: isInRegion?.(item) ?? false }));
  return rows.sort((a, b) => Number(b.isInRegion) - Number(a.isInRegion) || nearestFirst(a, b));
}

/** Rows from one sortNearby call are all measured or all not, so unmeasured rows tie. */
export function nearestFirst(a: NearbyRow<Place>, b: NearbyRow<Place>): number {
  return (a.miles ?? 0) - (b.miles ?? 0);
}

/** As sortNearby, but with no position each group is newest first, since nothing is nearest. */
export function sortReports<T extends Place & Pick<PlaceReport, 'obsDt'>>(
  reports: readonly T[],
  position: LngLat | null,
  isInRegion: RegionTest | null
): NearbyRow<T>[] {
  const ordered = position ? reports : [...reports].sort((a, b) => b.obsDt.localeCompare(a.obsDt));
  return sortNearby(ordered, position, isInRegion);
}

/**
 * Shows each species once. eBird returns every report of a notable species, so only the first is kept, and a species
 * shown as notable is left out of the regular rows.
 * @param notable rows as sortReports orders them, so the report kept is in the region if one is, else the nearest, or
 * the newest with no position
 */
export function groupSightings<T extends Sighting>(
  regular: readonly NearbyRow<T>[],
  notable: readonly NearbyRow<T>[]
): SightingGroups<T> {
  const notableSpecies = new Set<string>();
  const firstNotable = notable.filter((row) => {
    if (notableSpecies.has(row.item.speciesCode)) return false;
    notableSpecies.add(row.item.speciesCode);
    return true;
  });
  return { notable: firstNotable, regular: regular.filter((row) => !notableSpecies.has(row.item.speciesCode)) };
}

interface PlaceReport {
  readonly locId: string;
  /** eBird's local date and time, as `YYYY-MM-DD HH:mm` or `YYYY-MM-DD`, so later sorts after earlier. */
  readonly obsDt: string;
}

/** @returns one report for each place, the latest there */
export function latestAtEachPlace<T extends PlaceReport>(reports: readonly T[]): T[] {
  const latest = new Map<string, T>();
  for (const report of reports) {
    const kept = latest.get(report.locId);
    if (!kept || report.obsDt > kept.obsDt) latest.set(report.locId, report);
  }
  return [...latest.values()];
}

/**
 * @param wide the main search's reports, one per species
 * @param close reports from the closer look, any number per species
 * @returns one report per species: its newest inside, else its report from the main search
 */
export function withNewestInside<T extends Sighting & Pick<PlaceReport, 'obsDt'>>(
  wide: readonly T[],
  close: readonly T[],
  isInside: RegionTest
): T[] {
  const kept = new Map<string, T>(wide.map((report) => [report.speciesCode, report]));
  const newestInside = new Map<string, T>();
  for (const report of [...wide, ...close]) {
    if (!isInside(report)) continue;
    const newest = newestInside.get(report.speciesCode);
    if (!newest || report.obsDt > newest.obsDt) newestInside.set(report.speciesCode, report);
  }
  for (const [speciesCode, report] of newestInside) kept.set(speciesCode, report);
  return [...kept.values()];
}

interface VisitedPlace extends Place {
  readonly locId: string;
  /** eBird's local date and time of the latest report there, as in PlaceReport. */
  readonly latestObsDt?: string;
}

/**
 * @param now the moment the days back count from
 * @returns the IDs of the places inside with a report in the days back, or with no latest report date given
 */
export function recentlyVisitedInside(
  places: readonly VisitedPlace[],
  isInside: RegionTest,
  backDays: number,
  now: Date
): string[] {
  const cutoff = new Date(now.getFullYear(), now.getMonth(), now.getDate() - backDays);
  const cutoffDay = [
    cutoff.getFullYear(),
    String(cutoff.getMonth() + 1).padStart(2, '0'),
    String(cutoff.getDate()).padStart(2, '0'),
  ].join('-');
  return places
    .filter((place) => isInside(place) && (place.latestObsDt === undefined || place.latestObsDt.slice(0, 10) >= cutoffDay))
    .map((place) => place.locId);
}

/**
 * Case, accents, spaces, and punctuation dropped, so "coopers", "red breasted", and "ruppell" find "Cooper's Hawk",
 * "Red-breasted Nuthatch", and "Rüppell's Warbler".
 */
export function speciesSearchKey(text: string): string {
  return text.normalize('NFD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

export interface SpeciesChoice {
  readonly speciesCode: string;
  readonly comName: string;
}

/** @returns the species in both lists, by common name */
export function speciesChoices(groups: SightingGroups<Sighting & { readonly comName: string }>): SpeciesChoice[] {
  return [...groups.notable, ...groups.regular]
    .map(({ item }) => ({ speciesCode: item.speciesCode, comName: item.comName }))
    .sort((a, b) => a.comName.localeCompare(b.comName));
}

/** @returns the choices whose common name holds the typed text anywhere, none for text with no letters or digits */
export function matchingSpecies(choices: readonly SpeciesChoice[], text: string): SpeciesChoice[] {
  const searchKey = speciesSearchKey(text);
  if (searchKey === '') return [];
  return choices.filter((choice) => speciesSearchKey(choice.comName).includes(searchKey));
}

/**
 * @param speciesCode the picked species, or null for every row
 * @returns only that species' rows
 */
export function onlySpecies<T extends Sighting>(groups: SightingGroups<T>, speciesCode: string | null): SightingGroups<T> {
  if (speciesCode === null) return groups;
  const isPicked = (row: NearbyRow<T>): boolean => row.item.speciesCode === speciesCode;
  return { notable: groups.notable.filter(isPicked), regular: groups.regular.filter(isPicked) };
}

export type SightingOrder = 'name' | 'place' | 'date' | 'distance';

interface SortableSighting extends Sighting, Pick<PlaceReport, 'obsDt'> {
  readonly comName: string;
  readonly locName: string;
}

/**
 * @param chosen the order the person picked, or null for none
 * @returns the order to show: Distance falls back to Date with nothing to measure from
 */
export function sightingOrder(chosen: SightingOrder | null, hasOrigin: boolean): SightingOrder {
  if (chosen === 'distance' || chosen === null) return hasOrigin ? 'distance' : 'date';
  return chosen;
}

function byName(a: NearbyRow<SortableSighting>, b: NearbyRow<SortableSighting>): number {
  return a.item.comName.localeCompare(b.item.comName);
}

function byOrder(order: SightingOrder, a: NearbyRow<SortableSighting>, b: NearbyRow<SortableSighting>): number {
  switch (order) {
    case 'name':
      return byName(a, b);
    case 'place':
      return a.item.locName.localeCompare(b.item.locName);
    case 'date':
      return b.item.obsDt.localeCompare(a.item.obsDt);
    case 'distance':
      return nearestFirst(a, b);
  }
}

/**
 * Sorts after groupSightings, so the notable report kept per species does not change with the order.
 * @returns each list in the region first, then the rest, each by the order, ties by name, then nearest
 */
export function sortSightings<T extends SortableSighting>(
  groups: SightingGroups<T>,
  order: SightingOrder
): SightingGroups<T> {
  const inOrder = (a: NearbyRow<T>, b: NearbyRow<T>): number =>
    Number(b.isInRegion) - Number(a.isInRegion) || byOrder(order, a, b) || byName(a, b) || nearestFirst(a, b);
  const sorted = (rows: readonly NearbyRow<T>[]): NearbyRow<T>[] => [...rows].sort(inOrder);
  return { notable: sorted(groups.notable), regular: sorted(groups.regular) };
}

/** A picked notable species hides Recent sightings, so the tab does not say nothing was reported. */
export function isRecentSightingsHidden(shown: SightingGroups<Sighting>, isOneSpecies: boolean): boolean {
  return isOneSpecies && shown.regular.length === 0 && shown.notable.length > 0;
}

/** The line Recent sightings shows when it has no rows. */
export function noRecentSightingsText(shown: SightingGroups<Sighting>): string {
  return `${shown.notable.length > 0 ? 'No other' : 'No'} sightings reported here in that time.`;
}

/**
 * With a pinned query, that query, so every place in it is listed wherever the person stands.
 * With none, a radius around where the person was at the last query, moved once they are half the radius
 * away, so places within half the radius of them are always listed.
 * @param pinnedQuery the search the app holds in place, or null to follow the person
 * @param lastQuery the query in use, or null before the first
 * @param radiusMiles how far around the person to search when nothing is pinned; a change starts a new search
 * @returns the query to use now, or null when nothing is pinned and there is no position yet
 */
export function nearbyQuery(
  pinnedQuery: NearbyQuery | null,
  position: LngLat | null,
  lastQuery: NearbyQuery | null,
  radiusMiles: number
): NearbyQuery | null {
  if (pinnedQuery) return pinnedQuery;
  if (!position) return null;
  const isStillCovered =
    lastQuery !== null &&
    lastQuery.radiusMiles === radiusMiles &&
    distanceMiles(lastQuery.center, position) <= radiusMiles / 2;
  if (isStillCovered) return lastQuery;
  return { center: position, radiusMiles };
}

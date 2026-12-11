import { setTimeout as wait } from 'node:timers/promises';
import { booleanPointInPolygon } from '@turf/boolean-point-in-polygon';
import { circle } from '@turf/circle';
import { CBC_CIRCLE_RADIUS_MILES } from '../../../../apps/cbc-manager/src/services/cbcCircle.ts';

export type Position = readonly [number, number];
export type Ring = readonly Position[];

export interface CircleCenter {
  readonly lat: number;
  readonly lng: number;
}

/** One side of an area: a road or river in one or more unconnected pieces, or the circle edge. */
export type Side =
  | { readonly label: string; readonly kind: 'line'; readonly pieces: readonly Ring[]; readonly near?: Position }
  | { readonly label: string; readonly kind: 'circle'; readonly near?: Position; readonly isLongArc?: boolean };

/** An OpenStreetMap way, or a line from a GeoJSON file. A one-way line points the way traffic goes. */
export interface RoadWay {
  readonly line: Ring;
  readonly isOneWay: boolean;
}

export const HEADINGS = ['north', 'south', 'east', 'west'] as const;
export type Heading = (typeof HEADINGS)[number];

export interface AreaOutline {
  readonly name: string;
  readonly ring: Ring;
}

export interface GridCluster {
  readonly codes: readonly string[];
  readonly squareMeters: number;
  readonly samplePoint: Position;
}

/** Gaps and overlaps list only the largest `REPORT_LIMIT`; the counts give the totals. */
export interface TilingReport {
  readonly spacingMeters: number;
  readonly gapCount: number;
  readonly gaps: readonly GridCluster[];
  readonly overlapCount: number;
  readonly overlaps: readonly GridCluster[];
  readonly outsideCircle: readonly { readonly name: string; readonly farthestMeters: number }[];
}

export const REPORT_LIMIT = 20;
export const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
/** The public server turns queries away when busy; four tries over about a minute ride out most of that. */
const OVERPASS_WAITS_MS = [5_000, 15_000, 40_000];
const OVERPASS_TIMEOUT_MS = 120_000;
/** overpass-api.de refuses Node's default user agent. */
const OVERPASS_USER_AGENT = 'circle-maps-from-images (birdspotter CBC Circle Manager skill)';
/** The manager reads this name as the circle, not an area. A name with a leading number would become that area's code. */
export const CIRCLE_NAME = 'Circle boundary';
const CIRCLE_RADIUS_METERS = CBC_CIRCLE_RADIUS_MILES * 1609.344;
/** Crossings closer than this are one corner: roads that meet at a shared OpenStreetMap node cross on every segment that touches it. */
const SAME_CORNER_METERS = 1;
/** Statuses the public server sends when busy; any other failure means the query itself is wrong. */
const OVERPASS_BUSY_STATUSES = new Set([429, 502, 503, 504]);
const OVERPASS_ERROR_TEXT_LIMIT = 300;
const CIRCLE_STEPS = 720;
const METERS_PER_DEGREE = (6_371_000 * Math.PI) / 180;
/** Two lines that pass this close count as meeting, as at a T junction where one road ends at another. */
export const CORNER_SNAP_METERS = 60;
const OUTSIDE_CIRCLE_TOLERANCE_METERS = 30;
const GRID_OFFSET = 0.37;
/** Matches the leading code the circle manager reads from a name, such as `17 - Bloomington` or `Area 4N`. */
const AREA_NAME_CODE = /^(?:(?:area|sector|zone|territory)\s*#?\s*[0-9]{1,2}[A-Za-z]?\b|[0-9]{1,2}[A-Za-z]?(?:\s*[-:–—]|$))/i;

export class AreaMapsInputError extends Error {
  readonly source: string;
  constructor(source: string, problem: string) {
    super(`area-maps: ${source}: ${problem}`);
    this.name = 'AreaMapsInputError';
    this.source = source;
  }
}

export class RoadBranchesError extends Error {
  readonly label: string;
  readonly at: Position;
  constructor(label: string, at: Position) {
    super(
      `area-maps: ${label} branches at ${JSON.stringify(at)}. Give a divided road a "direction" to keep one carriageway, or narrow the query to drop the branch.`
    );
    this.name = 'RoadBranchesError';
    this.label = label;
    this.at = at;
  }
}

export class SideBrokenError extends Error {
  readonly label: string;
  readonly breakFrom: Position;
  readonly breakTo: Position;
  constructor(label: string, breakFrom: Position, breakTo: Position) {
    super(
      `area-maps: ${label} has a break between its two corners, nearest ends ${JSON.stringify(breakFrom)} and ${JSON.stringify(breakTo)}. If the drawn line runs across it, add a drawn piece between those ends.`
    );
    this.name = 'SideBrokenError';
    this.label = label;
    this.breakFrom = breakFrom;
    this.breakTo = breakTo;
  }
}

/** Two neighboring sides never meet. `endingSide` is the one whose end comes closest to `otherSide`. */
export class CornerNotFoundError extends Error {
  readonly endingSide: string;
  readonly otherSide: string;
  readonly closestMeters: number;
  readonly end: Position;
  readonly nearest: Position;
  constructor(endingSide: string, otherSide: string, closestMeters: number, end: Position, nearest: Position) {
    super(
      `area-maps: ${endingSide} ends at ${JSON.stringify(end)}, ${Math.round(closestMeters)} m short of ${otherSide} at ${JSON.stringify(nearest)}`
    );
    this.name = 'CornerNotFoundError';
    this.endingSide = endingSide;
    this.otherSide = otherSide;
    this.closestMeters = closestMeters;
    this.end = end;
    this.nearest = nearest;
  }
}

export class CornerAmbiguousError extends Error {
  readonly from: string;
  readonly to: string;
  readonly candidates: readonly Position[];
  constructor(from: string, to: string, candidates: readonly Position[]) {
    super(
      `area-maps: ${from} meets ${to} ${candidates.length} times; give ${from} a "near" point at the right corner. Crossings: ${JSON.stringify(candidates)}`
    );
    this.name = 'CornerAmbiguousError';
    this.from = from;
    this.to = to;
    this.candidates = candidates;
  }
}

export class OverpassUnavailableError extends Error {
  readonly attempts: number;
  readonly lastProblem: string;
  constructor(attempts: number, lastProblem: string) {
    super(`area-maps: Overpass gave no answer after ${attempts} tries; last: ${lastProblem}`);
    this.name = 'OverpassUnavailableError';
    this.attempts = attempts;
    this.lastProblem = lastProblem;
  }
}

/**
 * @returns the answer, or the reason to try again
 * @throws OverpassQueryError when the server rejects the query itself, so trying again cannot help
 */
async function overpassAttempt(query: string, url: string): Promise<{ answer?: unknown; problem: string }> {
  let response: Response;
  let text: string;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'user-agent': OVERPASS_USER_AGENT },
      body: new URLSearchParams({ data: query }),
      signal: AbortSignal.timeout(OVERPASS_TIMEOUT_MS),
    });
    text = await response.text();
  } catch (error) {
    return { problem: error instanceof Error ? error.message : String(error) };
  }
  if (OVERPASS_BUSY_STATUSES.has(response.status)) return { problem: `HTTP ${response.status}` };
  if (!response.ok) throw new OverpassQueryError(response.status, text.slice(0, OVERPASS_ERROR_TEXT_LIMIT));
  let answer: unknown;
  try {
    answer = JSON.parse(text);
  } catch {
    return { problem: 'the answer is not JSON' };
  }
  if (isRecord(answer) && typeof answer.error === 'string') throw new OverpassQueryError(response.status, answer.error);
  if (!isRecord(answer) || !Array.isArray(answer.elements)) return { problem: 'no "elements" in the answer' };
  // Overpass sends a remark, with whatever it found so far, when a query runs out of time or memory.
  if (typeof answer.remark === 'string') return { problem: answer.remark };
  return { answer, problem: '' };
}

/**
 * Runs an Overpass QL query, waiting and retrying while the server is busy.
 * @returns the JSON answer, which holds an `elements` list
 * @throws OverpassUnavailableError when every try fails
 * @throws OverpassQueryError when the server rejects the query
 */
export async function fetchOverpass(query: string, url = OVERPASS_URL, waitsMs: readonly number[] = OVERPASS_WAITS_MS): Promise<unknown> {
  let problem = '';
  for (let attempt = 0; attempt <= waitsMs.length; attempt += 1) {
    if (attempt > 0) await wait(waitsMs[attempt - 1]);
    const result = await overpassAttempt(query, url);
    if (result.answer !== undefined) return result.answer;
    problem = result.problem;
  }
  throw new OverpassUnavailableError(waitsMs.length + 1, problem);
}

export class OverpassQueryError extends Error {
  readonly status: number;
  readonly detail: string;
  constructor(status: number, detail: string) {
    super(`area-maps: Overpass refused the query (HTTP ${status}): ${detail}`);
    this.name = 'OverpassQueryError';
    this.status = status;
    this.detail = detail;
  }
}

/** Flat x/y meters around the circle center. Plenty accurate across 15 miles. */
interface Projection {
  toXy(p: Position): readonly [number, number];
  toLngLat(xy: readonly [number, number]): Position;
}

function projectionAt(center: CircleCenter): Projection {
  const xScale = METERS_PER_DEGREE * Math.cos((center.lat * Math.PI) / 180);
  return {
    toXy: ([lng, lat]) => [(lng - center.lng) * xScale, (lat - center.lat) * METERS_PER_DEGREE],
    toLngLat: ([x, y]) => [round6(center.lng + x / xScale), round6(center.lat + y / METERS_PER_DEGREE)],
  };
}

function round6(n: number): number {
  return Math.round(n * 1e6) / 1e6;
}

/** @throws AreaMapsInputError when the center is not a latitude and longitude */
export function parseCenter(text: string): CircleCenter {
  const parts = text.split(',').map((part) => part.trim());
  const [lat, lng] = parts.map(Number);
  const isValid = parts.length === 2 && !parts.includes('') && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  if (!isValid) throw new AreaMapsInputError('--center', `expected "lat,lng", got "${text}"`);
  return { lat, lng };
}

export function circleRing(center: CircleCenter): Ring {
  const polygon = circle([center.lng, center.lat], CBC_CIRCLE_RADIUS_MILES, { steps: CIRCLE_STEPS, units: 'miles' });
  return polygon.geometry.coordinates[0].map(([lng, lat]) => [round6(lng), round6(lat)] as const);
}

function isPosition(value: unknown): value is Position {
  return (
    Array.isArray(value) &&
    value.length >= 2 &&
    typeof value[0] === 'number' &&
    typeof value[1] === 'number' &&
    Math.abs(value[0]) <= 180 &&
    Math.abs(value[1]) <= 90
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function linesFromGeometry(geometry: unknown, source: string): RoadWay[] {
  if (!isRecord(geometry)) throw new AreaMapsInputError(source, 'a feature has no geometry');
  const { type, coordinates } = geometry;
  const toLine = (value: unknown): Ring => {
    if (!Array.isArray(value) || value.length < 2 || !value.every(isPosition)) {
      throw new AreaMapsInputError(source, 'a line has fewer than 2 positions, or a position off the globe');
    }
    return value.map(([lng, lat]) => [lng, lat] as const);
  };
  const asWay = (value: unknown): RoadWay => ({ line: toLine(value), isOneWay: false });
  if (type === 'LineString') return [asWay(coordinates)];
  if (type === 'MultiLineString' && Array.isArray(coordinates)) return coordinates.map(asWay);
  throw new AreaMapsInputError(source, `expected LineString or MultiLineString, got ${String(type)}`);
}

const ONE_WAY_FORWARD = new Set(['yes', 'true', '1']);

function linesFromOverpassWay(element: Record<string, unknown>, source: string): RoadWay[] {
  if (element.type !== 'way') return [];
  const geometry = element.geometry;
  if (!Array.isArray(geometry)) {
    throw new AreaMapsInputError(source, 'an Overpass way has no geometry; query with "out geom"');
  }
  const line: unknown[] = geometry.map((node: unknown) => (isRecord(node) ? [node.lon, node.lat] : null));
  if (line.length < 2 || !line.every(isPosition)) {
    throw new AreaMapsInputError(source, 'an Overpass way has fewer than 2 nodes, or a node off the globe');
  }
  const positions = line.map(([lng, lat]) => [lng, lat] as const);
  const oneway = isRecord(element.tags) ? element.tags.oneway : undefined;
  if (oneway === '-1') return [{ line: reversed(positions), isOneWay: true }];
  return [{ line: positions, isOneWay: typeof oneway === 'string' && ONE_WAY_FORWARD.has(oneway) }];
}

function reversed<T>(items: readonly T[]): T[] {
  return [...items].reverse();
}

/**
 * Reads a saved road or river: an Overpass JSON answer (`out geom`), or GeoJSON lines.
 * @throws AreaMapsInputError when it holds no lines
 */
export function readRoadLines(data: unknown, source: string): RoadWay[] {
  if (!isRecord(data)) throw new AreaMapsInputError(source, 'not a JSON object');
  let lines: RoadWay[];
  if (Array.isArray(data.elements)) {
    lines = data.elements.filter(isRecord).flatMap((element) => linesFromOverpassWay(element, source));
  } else if (data.type === 'FeatureCollection' && Array.isArray(data.features)) {
    lines = data.features.flatMap((feature: unknown) =>
      linesFromGeometry(isRecord(feature) ? feature.geometry : undefined, source)
    );
  } else if (data.type === 'Feature') {
    lines = linesFromGeometry(data.geometry, source);
  } else {
    lines = linesFromGeometry(data, source);
  }
  if (lines.length === 0) throw new AreaMapsInputError(source, 'holds no lines');
  return lines;
}

/** Keeps two-way lines and the one-way lines whose traffic heads roughly `heading`: one carriageway of a divided road. */
export function keepHeading(ways: readonly RoadWay[], heading: Heading): RoadWay[] {
  return ways.filter(({ line, isOneWay }) => {
    if (!isOneWay) return true;
    const [startLng, startLat] = line[0];
    const [endLng, endLat] = line[line.length - 1];
    if (heading === 'north') return endLat > startLat;
    if (heading === 'south') return endLat < startLat;
    if (heading === 'east') return endLng > startLng;
    return endLng < startLng;
  });
}

/** About 20 cm: OpenStreetMap ends match exactly, and a drawn piece copied from an error's 6-decimal ends lands this close. */
const SAME_END_DEGREES = 2e-6;

function samePosition(a: Position, b: Position): boolean {
  return Math.abs(a[0] - b[0]) <= SAME_END_DEGREES && Math.abs(a[1] - b[1]) <= SAME_END_DEGREES;
}

/**
 * Chains OpenStreetMap ways that share end nodes. A road with breaks, such as a street cut by a park, gives one line per stretch.
 * @throws RoadBranchesError when three or more ways meet at one end
 */
export function joinRoad(label: string, ways: readonly Ring[]): Ring[] {
  const lines: Ring[] = [];
  let rest = [...ways];
  while (rest.length > 0) {
    let line: Position[] = [...rest[0]];
    rest = rest.slice(1);
    for (let grew = true; grew; ) {
      const head = line[0];
      const tail = line[line.length - 1];
      const touches = (end: Position) => rest.filter((way) => samePosition(end, way[0]) || samePosition(end, way[way.length - 1]));
      const atTail = touches(tail);
      const atHead = touches(head);
      if (atTail.length > 1) throw new RoadBranchesError(label, tail);
      if (atHead.length > 1) throw new RoadBranchesError(label, head);
      const way = atTail[0] ?? atHead[0];
      grew = way !== undefined;
      if (way === undefined) continue;
      rest = rest.filter((other) => other !== way);
      if (samePosition(tail, way[0])) line = [...line, ...way.slice(1)];
      else if (samePosition(tail, way[way.length - 1])) line = [...line, ...reversed(way).slice(1)];
      else if (samePosition(head, way[way.length - 1])) line = [...way.slice(0, -1), ...line];
      else line = [...reversed(way).slice(0, -1), ...line];
    }
    lines.push(line);
  }
  return lines;
}

/** A place on a line: segment index and fraction along it. */
interface LineSpot {
  readonly segment: number;
  readonly t: number;
}

/** Where two sides meet. `lineA` and `lineB` say which piece of each side. */
interface Meeting {
  readonly lineA: number;
  readonly lineB: number;
  readonly onA: LineSpot;
  readonly onB: LineSpot;
  readonly xyA: readonly [number, number];
  readonly xyB: readonly [number, number];
  readonly gapMeters: number;
}

type Xy = readonly [number, number];

function crossing(p: Xy, p2: Xy, q: Xy, q2: Xy): { t: number; u: number } | null {
  const r = [p2[0] - p[0], p2[1] - p[1]];
  const s = [q2[0] - q[0], q2[1] - q[1]];
  const denominator = r[0] * s[1] - r[1] * s[0];
  if (denominator === 0) return null;
  const qp = [q[0] - p[0], q[1] - p[1]];
  const t = (qp[0] * s[1] - qp[1] * s[0]) / denominator;
  const u = (qp[0] * r[1] - qp[1] * r[0]) / denominator;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? { t, u } : null;
}

function closestOnSegment(point: Xy, a: Xy, b: Xy): { t: number; xy: Xy; meters: number } {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared === 0 ? 0 : Math.min(1, Math.max(0, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / lengthSquared));
  const xy: Xy = [a[0] + t * dx, a[1] + t * dy];
  return { t, xy, meters: Math.hypot(point[0] - xy[0], point[1] - xy[1]) };
}

function along(line: readonly Xy[], spot: LineSpot): Xy {
  const a = line[spot.segment];
  const b = line[spot.segment + 1];
  return [a[0] + spot.t * (b[0] - a[0]), a[1] + spot.t * (b[1] - a[1])];
}

function crossings(a: readonly Xy[], b: readonly Xy[]): Omit<Meeting, 'lineA' | 'lineB'>[] {
  const found: Omit<Meeting, 'lineA' | 'lineB'>[] = [];
  for (let i = 0; i < a.length - 1; i += 1) {
    for (let j = 0; j < b.length - 1; j += 1) {
      const hit = crossing(a[i], a[i + 1], b[j], b[j + 1]);
      if (!hit) continue;
      const onA = { segment: i, t: hit.t };
      const xy = along(a, onA);
      found.push({ onA, onB: { segment: j, t: hit.u }, xyA: xy, xyB: xy, gapMeters: 0 });
    }
  }
  return found;
}

/** Where the ends of each line come closest to the other line: a T junction or a road that stops just short. */
function nearestApproach(a: readonly Xy[], b: readonly Xy[]): Omit<Meeting, 'lineA' | 'lineB'> & { isEndOnA: boolean } {
  const fromEnds = (ends: readonly Xy[], ownIndex: (end: number) => LineSpot, other: readonly Xy[], endsAreA: boolean) =>
    ends.flatMap((end, endIndex) =>
      other.slice(0, -1).map((start, j) => {
        const hit = closestOnSegment(end, start, other[j + 1]);
        const own = ownIndex(endIndex);
        const onOther = { segment: j, t: hit.t };
        return endsAreA
          ? { onA: own, onB: onOther, xyA: end, xyB: hit.xy, gapMeters: hit.meters, isEndOnA: true }
          : { onA: onOther, onB: own, xyA: hit.xy, xyB: end, gapMeters: hit.meters, isEndOnA: false };
      })
    );
  const endSpot = (line: readonly Xy[]) => (end: number) =>
    end === 0 ? { segment: 0, t: 0 } : { segment: line.length - 2, t: 1 };
  const candidates = [
    ...fromEnds([a[0], a[a.length - 1]], endSpot(a), b, true),
    ...fromEnds([b[0], b[b.length - 1]], endSpot(b), a, false),
  ];
  return candidates.reduce((best, next) => (next.gapMeters < best.gapMeters ? next : best));
}

function distance(a: Xy, b: Xy): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

/**
 * Finds where side `a` hands over to side `b`.
 * @throws CornerNotFoundError when they never come within `CORNER_SNAP_METERS`
 * @throws CornerAmbiguousError when they cross more than once and `near` does not pick one
 */
function cornerBetween(
  a: Side,
  aLines: readonly (readonly Xy[])[],
  b: Side,
  bLines: readonly (readonly Xy[])[],
  near: Xy | undefined,
  projection: Projection
): Meeting {
  const pairs = aLines.flatMap((aLine, lineA) => bLines.map((bLine, lineB) => ({ aLine, bLine, lineA, lineB })));
  const found = pairs
    .flatMap(({ aLine, bLine, lineA, lineB }) => crossings(aLine, bLine).map((meeting) => ({ ...meeting, lineA, lineB })))
    .filter((meeting, i, all) => !all.slice(0, i).some((earlier) => distance(earlier.xyA, meeting.xyA) < SAME_CORNER_METERS));
  if (found.length === 0) {
    const closest = pairs
      .map(({ aLine, bLine, lineA, lineB }) => ({ ...nearestApproach(aLine, bLine), lineA, lineB }))
      .reduce((best, next) => (next.gapMeters < best.gapMeters ? next : best));
    if (closest.gapMeters > CORNER_SNAP_METERS) {
      const [ending, other] = closest.isEndOnA ? [a, b] : [b, a];
      const [end, nearest] = closest.isEndOnA ? [closest.xyA, closest.xyB] : [closest.xyB, closest.xyA];
      throw new CornerNotFoundError(ending.label, other.label, closest.gapMeters, projection.toLngLat(end), projection.toLngLat(nearest));
    }
    return closest;
  }
  if (found.length === 1) return found[0];
  if (near === undefined) {
    throw new CornerAmbiguousError(a.label, b.label, found.map((m) => projection.toLngLat(m.xyA)));
  }
  return found.reduce((best, next) => (distance(next.xyA, near) < distance(best.xyA, near) ? next : best));
}

function isBefore(x: LineSpot, y: LineSpot): boolean {
  return x.segment < y.segment || (x.segment === y.segment && x.t <= y.t);
}

/** The line between two spots, walking forward from `from` to `to`. */
function forwardPiece(line: readonly Xy[], from: LineSpot, to: LineSpot): Xy[] {
  return [along(line, from), ...line.slice(from.segment + 1, to.segment + 1), along(line, to)];
}

function pathMeters(points: readonly Xy[]): number {
  return points.slice(1).reduce((sum, point, i) => sum + distance(points[i], point), 0);
}

/** A closed line (the circle) can be walked either way between two spots; the area takes the shorter way unless told otherwise. */
function piece(line: readonly Xy[], from: LineSpot, to: LineSpot, isClosed: boolean, isLongArc: boolean): Xy[] {
  const direct = isBefore(from, to) ? forwardPiece(line, from, to) : reversed(forwardPiece(line, to, from));
  if (!isClosed) return direct;
  const lastSpot = { segment: line.length - 2, t: 1 };
  const firstSpot = { segment: 0, t: 0 };
  const wrapped = isBefore(from, to)
    ? reversed([...forwardPiece(line, to, lastSpot), ...forwardPiece(line, firstSpot, from)])
    : [...forwardPiece(line, from, lastSpot), ...forwardPiece(line, firstSpot, to)];
  const isDirectShorter = pathMeters(direct) <= pathMeters(wrapped);
  return isDirectShorter === isLongArc ? wrapped : direct;
}

/** The closest pair of ends between two pieces of one side, for the agent to bridge. */
function brokenSide(label: string, entered: readonly Xy[], left: readonly Xy[], projection: Projection): SideBrokenError {
  const ends = (line: readonly Xy[]) => [line[0], line[line.length - 1]];
  const pairs = ends(entered).flatMap((from) => ends(left).map((to) => ({ from, to })));
  const { from, to } = pairs.reduce((best, next) => (distance(next.from, next.to) < distance(best.from, best.to) ? next : best));
  return new SideBrokenError(label, projection.toLngLat(from), projection.toLngLat(to));
}

function withoutRepeats(points: readonly Xy[]): Xy[] {
  return points.filter((point, i) => i === 0 || distance(point, points[i - 1]) > 0.01);
}

/**
 * Builds an area's closed outline from its sides, listed in order around the area.
 * Each side runs from where it meets the side before it to where it meets the side after it.
 * @throws AreaMapsInputError when there are fewer than 2 sides, or the sides close no area
 * @throws SideBrokenError when a side's two corners fall on different pieces of it
 */
export function buildOutline(name: string, sides: readonly Side[], center: CircleCenter): AreaOutline {
  if (!AREA_NAME_CODE.test(name.trim())) {
    throw new AreaMapsInputError(name, 'the name must start with the area code, such as "17 - Bloomington"');
  }
  if (sides.length < 2) throw new AreaMapsInputError(name, 'an area needs at least 2 sides');
  const projection = projectionAt(center);
  const circleXy = circleRing(center).map(projection.toXy);
  const lines = sides.map((side) =>
    side.kind === 'circle' ? [circleXy] : side.pieces.map((piece) => piece.map(projection.toXy))
  );
  const corners = sides.map((side, i) => {
    const next = (i + 1) % sides.length;
    const near = side.near === undefined ? undefined : projection.toXy(side.near);
    return cornerBetween(side, lines[i], sides[next], lines[next], near, projection);
  });
  const xyRing = sides.flatMap((side, i) => {
    const entering = corners[(i - 1 + sides.length) % sides.length];
    const leaving = corners[i];
    if (entering.lineB !== leaving.lineA) {
      throw brokenSide(side.label, lines[i][entering.lineB], lines[i][leaving.lineA], projection);
    }
    const isLongArc = side.kind === 'circle' && side.isLongArc === true;
    return piece(lines[i][leaving.lineA], entering.onB, leaving.onA, side.kind === 'circle', isLongArc);
  });
  const closed = withoutRepeats([...xyRing, xyRing[0]]);
  if (closed.length < 4) throw new AreaMapsInputError(name, 'the sides meet at one point and close no area');
  return { name: name.trim(), ring: closed.map(projection.toLngLat) };
}

function bounds(ring: Ring): readonly [number, number, number, number] {
  const lngs = ring.map(([lng]) => lng);
  const lats = ring.map(([, lat]) => lat);
  return [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)];
}

function codesAt(point: Position, areas: readonly { name: string; ring: Ring; box: readonly number[] }[]): string[] {
  return areas
    .filter(({ box }) => point[0] >= box[0] && point[0] <= box[2] && point[1] >= box[1] && point[1] <= box[3])
    .filter(({ ring }) =>
      booleanPointInPolygon(
        [point[0], point[1]],
        { type: 'Polygon', coordinates: [ring.map(([lng, lat]) => [lng, lat])] },
        { ignoreBoundary: true }
      )
    )
    .map(({ name }) => name);
}

/** Groups grid cells that touch and hold the same area names. */
function clusters(cells: ReadonlyMap<string, { codes: string[]; point: Position }>, spacing: number): GridCluster[] {
  const seen = new Set<string>();
  const result: GridCluster[] = [];
  for (const [key, cell] of cells) {
    if (seen.has(key)) continue;
    const label = cell.codes.join('|');
    const queue = [key];
    seen.add(key);
    let count = 0;
    while (queue.length > 0) {
      const current = queue.pop() as string;
      count += 1;
      const [col, row] = current.split(',').map(Number);
      for (const neighbor of [`${col + 1},${row}`, `${col - 1},${row}`, `${col},${row + 1}`, `${col},${row - 1}`]) {
        if (seen.has(neighbor) || cells.get(neighbor)?.codes.join('|') !== label) continue;
        seen.add(neighbor);
        queue.push(neighbor);
      }
    }
    result.push({ codes: cell.codes, squareMeters: count * spacing * spacing, samplePoint: cell.point });
  }
  return result.sort((a, b) => b.squareMeters - a.squareMeters);
}

/**
 * Samples a grid of points inside the circle and reports places no area covers, places two or more areas cover,
 * and areas that reach past the circle.
 */
export function checkTiling(areas: readonly AreaOutline[], center: CircleCenter, spacingMeters: number): TilingReport {
  const projection = projectionAt(center);
  const indexed = areas.map((area) => ({ name: area.name, ring: area.ring, box: bounds(area.ring) }));
  const gapCells = new Map<string, { codes: string[]; point: Position }>();
  const overlapCells = new Map<string, { codes: string[]; point: Position }>();
  const steps = Math.floor(CIRCLE_RADIUS_METERS / spacingMeters);
  for (let col = -steps; col <= steps; col += 1) {
    for (let row = -steps; row <= steps; row += 1) {
      // Off by a fraction of a step, so grid points do not land on edges drawn at round distances.
      const xy: Xy = [(col + GRID_OFFSET) * spacingMeters, (row + GRID_OFFSET) * spacingMeters];
      if (Math.hypot(xy[0], xy[1]) > CIRCLE_RADIUS_METERS - spacingMeters) continue;
      const point = projection.toLngLat(xy);
      const codes = codesAt(point, indexed);
      if (codes.length === 0) gapCells.set(`${col},${row}`, { codes, point });
      if (codes.length > 1) overlapCells.set(`${col},${row}`, { codes: codes.sort(), point });
    }
  }
  const outsideCircle = areas
    .map((area) => ({
      name: area.name,
      farthestMeters: Math.round(Math.max(...area.ring.map((p) => Math.hypot(...projection.toXy(p)))) - CIRCLE_RADIUS_METERS),
    }))
    .filter(({ farthestMeters }) => farthestMeters > OUTSIDE_CIRCLE_TOLERANCE_METERS);
  const gaps = clusters(gapCells, spacingMeters);
  const overlaps = clusters(overlapCells, spacingMeters);
  return {
    spacingMeters,
    gapCount: gaps.length,
    gaps: gaps.slice(0, REPORT_LIMIT),
    overlapCount: overlaps.length,
    overlaps: overlaps.slice(0, REPORT_LIMIT),
    outsideCircle,
  };
}

/** The file the circle manager imports: every area, then the circle so a new circle gets its true center. */
export function importFile(areas: readonly AreaOutline[], center: CircleCenter): object {
  const feature = (name: string, ring: Ring) => ({
    type: 'Feature',
    properties: { name },
    geometry: { type: 'Polygon', coordinates: [ring] },
  });
  return {
    type: 'FeatureCollection',
    features: [...areas.map((area) => feature(area.name, area.ring)), feature(CIRCLE_NAME, circleRing(center))],
  };
}

/**
 * Reads an area file written by the `outline` command.
 * @throws AreaMapsInputError when it is not one GeoJSON polygon feature with a name
 */
export function readAreaFile(data: unknown, source: string): AreaOutline {
  const isFeature = isRecord(data) && data.type === 'Feature' && isRecord(data.properties) && isRecord(data.geometry);
  if (!isFeature) throw new AreaMapsInputError(source, 'expected a GeoJSON Feature from the outline command');
  const { properties, geometry } = data as { properties: Record<string, unknown>; geometry: Record<string, unknown> };
  const rings = geometry.coordinates;
  const ring = Array.isArray(rings) ? rings[0] : undefined;
  const isValid =
    typeof properties.name === 'string' && geometry.type === 'Polygon' && Array.isArray(ring) && ring.length >= 4 && ring.every(isPosition);
  if (!isValid) throw new AreaMapsInputError(source, 'expected a named Polygon');
  return { name: properties.name as string, ring: (ring as Position[]).map(([lng, lat]) => [lng, lat] as const) };
}

export function areaFeature(area: AreaOutline): object {
  return { type: 'Feature', properties: { name: area.name }, geometry: { type: 'Polygon', coordinates: [area.ring] } };
}

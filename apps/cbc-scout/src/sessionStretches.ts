import { metersBetween, type CountSession, type Pause, type RoutePoint, type TravelMode } from './countSession.ts';

export interface Stretch {
  readonly mode: TravelMode;
  /** A straight line across a break in recording */
  readonly isGap: boolean;
  readonly startTime: number;
  readonly endTime: number;
  readonly miles: number;
  /** [longitude, latitude] pairs in time order */
  readonly path: readonly (readonly [number, number])[];
}

export interface SessionTotals {
  readonly totalHours: number;
  readonly footHours: number;
  readonly carHours: number;
  readonly footMiles: number;
  readonly carMiles: number;
  readonly gapMiles: number;
}

interface Segment {
  readonly from: RoutePoint;
  readonly to: RoutePoint;
  readonly isGap: boolean;
  /** A move across a pause: not counted, not drawn */
  readonly isPaused: boolean;
  readonly meters: number;
  readonly mode: TravelMode;
}

const CAR_SPEED_M_PER_S = 10_000 / 3600;
/** A shorter run of the other mode is taken as a stop at a light or GPS noise, not a change of mode. */
const MIN_STRETCH_MS = 2 * 60_000;
const METERS_PER_MILE = 1609.344;
const MS_PER_HOUR = 3_600_000;

function modeFromSpeed(meters: number, from: RoutePoint, to: RoutePoint): TravelMode {
  const seconds = (to.time - from.time) / 1000;
  return seconds > 0 && meters / seconds > CAR_SPEED_M_PER_S ? 'car' : 'foot';
}

function pauseEnd(pause: Pause): number {
  return pause.end ?? Number.POSITIVE_INFINITY;
}

function isPausedBetween(session: CountSession, from: number, to: number): boolean {
  return session.pauses.some((pause) => pause.start < to && from < pauseEnd(pause));
}

function isPausedAt(session: CountSession, time: number): boolean {
  return session.pauses.some((pause) => pause.start <= time && time < pauseEnd(pause));
}

function routeSegments(session: CountSession): Segment[] {
  const segments: Segment[] = [];
  let previous: RoutePoint | null = null;
  for (const track of session.tracks) {
    for (const [index, point] of track.entries()) {
      if (previous) {
        const meters = metersBetween(previous, point);
        const isGap = index === 0;
        const isPaused = isGap && isPausedBetween(session, previous.time, point.time);
        segments.push({ from: previous, to: point, isGap, isPaused, meters, mode: modeFromSpeed(meters, previous, point) });
      }
      previous = point;
    }
  }
  return segments;
}

function isOwnRun(segment: Segment): boolean {
  return segment.isGap || segment.isPaused;
}

/** Splits segments into runs of one mode; each gap and each pause is a run of its own. */
function runsOf(segments: readonly Segment[]): Segment[][] {
  const runs: Segment[][] = [];
  for (const segment of segments) {
    const run = runs.at(-1);
    const last = run?.at(-1);
    if (run && last && !isOwnRun(last) && !isOwnRun(segment) && last.mode === segment.mode) run.push(segment);
    else runs.push([segment]);
  }
  return runs;
}

function runDuration(run: readonly Segment[]): number {
  return run[run.length - 1].to.time - run[0].from.time;
}

function withShortRunsMerged(segments: readonly Segment[]): Segment[] {
  let previousMode: TravelMode | null = null;
  return runsOf(segments).flatMap((run) => {
    if (isOwnRun(run[0])) return run;
    const mode = previousMode !== null && runDuration(run) < MIN_STRETCH_MS ? previousMode : run[0].mode;
    previousMode = mode;
    return run.map((segment) => ({ ...segment, mode }));
  });
}

/** @returns the latest correction or mode choice covering `time`, or null when there is none */
function chosenModeAt(session: CountSession, time: number): TravelMode | null {
  const correction = session.corrections.filter((item) => item.from <= time && (item.to === null || time <= item.to)).at(-1);
  return correction?.mode ?? null;
}

function correctedMode(session: CountSession, segment: Segment): TravelMode {
  return chosenModeAt(session, (segment.from.time + segment.to.time) / 2) ?? segment.mode;
}

function toStretch(run: readonly Segment[]): Stretch {
  const meters = run.reduce((sum, segment) => sum + segment.meters, 0);
  return {
    mode: run[0].mode,
    isGap: run[0].isGap,
    startTime: run[0].from.time,
    endTime: run[run.length - 1].to.time,
    miles: meters / METERS_PER_MILE,
    path: [run[0].from, ...run.map((segment) => segment.to)].map((point) => [point.lng, point.lat] as const),
  };
}

/** The route in time order, each stretch with its mode: from speed, then the counter's corrections. Moves across a pause are left out. */
export function sessionStretches(session: CountSession): Stretch[] {
  const segments = withShortRunsMerged(routeSegments(session)).map((segment) => ({
    ...segment,
    mode: correctedMode(session, segment),
  }));
  return runsOf(segments)
    .filter((run) => !run[0].isPaused)
    .map(toStretch);
}

function milesFor(stretches: readonly Stretch[], keep: (stretch: Stretch) => boolean): number {
  return stretches.filter(keep).reduce((sum, stretch) => sum + stretch.miles, 0);
}

/**
 * The mode at `time`: the stretch's there, else the counter's choice, else the stretch before it, else the first
 * stretch, else on foot.
 */
function modeAt(session: CountSession, stretches: readonly Stretch[], time: number): TravelMode {
  const inStretch = stretches.find((stretch) => stretch.startTime <= time && time <= stretch.endTime);
  if (inStretch) return inStretch.mode;
  const before = stretches.filter((stretch) => stretch.endTime < time).at(-1);
  return chosenModeAt(session, time) ?? (before ?? stretches.at(0))?.mode ?? 'foot';
}

/**
 * The mode the count is in now, for the counter to see and change.
 * @param now may lag the clock, so the latest route point and mode choice count as now when later
 */
export function currentMode(session: CountSession, stretches: readonly Stretch[], now: number): TravelMode {
  const lastEnd = stretches.at(-1)?.endTime ?? session.startTime;
  const lastChoice = session.corrections.at(-1)?.from ?? session.startTime;
  const time = Math.max(now, lastEnd, lastChoice);
  // A choice wins over the last stretch, whose last segment can straddle the choice and keep the speed's mode.
  return chosenModeAt(session, time) ?? modeAt(session, stretches, time);
}

/** Milliseconds counted and by car, from start to `endTime` less every pause; time off the route takes `modeAt`'s mode. */
function countedMilliseconds(session: CountSession, stretches: readonly Stretch[], endTime: number) {
  const edges = [
    ...stretches.flatMap((stretch) => [stretch.startTime, stretch.endTime]),
    ...session.pauses.flatMap((pause) => [pause.start, pauseEnd(pause)]),
    ...session.corrections.map((correction) => correction.from),
  ].filter((time) => session.startTime < time && time < endTime);
  const times = [session.startTime, ...new Set(edges), endTime].sort((a, b) => a - b);
  let totalMs = 0;
  let carMs = 0;
  for (let index = 1; index < times.length; index += 1) {
    const [from, to] = [times[index - 1], times[index]];
    const middle = (from + to) / 2;
    if (isPausedAt(session, middle)) continue;
    totalMs += to - from;
    if (modeAt(session, stretches, middle) === 'car') carMs += to - from;
  }
  return { totalMs, carMs };
}

/**
 * @param now the end time while the session still runs
 * @returns the typed totals for a count typed in, else the totals of its route
 */
export function sessionTotals(session: CountSession, stretches: readonly Stretch[], now: number): SessionTotals {
  const typed = session.typedTotals;
  if (typed) return { ...typed, totalHours: typed.carHours + typed.footHours, gapMiles: 0 };
  const endTime = Math.max(session.startTime, session.stopTime ?? now);
  const { totalMs, carMs } = countedMilliseconds(session, stretches, endTime);
  return {
    totalHours: totalMs / MS_PER_HOUR,
    footHours: (totalMs - carMs) / MS_PER_HOUR,
    carHours: carMs / MS_PER_HOUR,
    footMiles: milesFor(stretches, (stretch) => stretch.mode === 'foot'),
    carMiles: milesFor(stretches, (stretch) => stretch.mode === 'car'),
    gapMiles: milesFor(stretches, (stretch) => stretch.isGap),
  };
}

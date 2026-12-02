import type { KeyValueStorage } from '@birdspotter/birding-core/storage.ts';

export type TravelMode = 'foot' | 'car';

export interface RoutePoint {
  readonly lng: number;
  readonly lat: number;
  /** Milliseconds since the epoch */
  readonly time: number;
}

/** The counter's mode for every route segment whose middle falls between `from` and `to`; null `to` is from then on. */
export interface ModeCorrection {
  readonly from: number;
  readonly to: number | null;
  readonly mode: TravelMode;
}

/** `left-area`: CBC Scout paused the count when the counter left the count's area. */
export type PauseReason = 'counter' | 'left-area';

/** Time the count was paused; null `end` while still paused. */
export interface Pause {
  readonly start: number;
  readonly end: number | null;
  readonly reason: PauseReason;
}

/** The area or circle active when the count started. */
export interface SessionArea {
  readonly name: string;
  /** Null for a circle saved with no area. */
  readonly code: string | null;
  readonly circleCode: string;
}

/** Effort the counter typed in instead of recording a route. */
export interface TypedTotals {
  readonly carHours: number;
  readonly footHours: number;
  readonly carMiles: number;
  readonly footMiles: number;
}

export interface CountSession {
  /** Tells one party's count from another's, so the compiler can spot the same count shared twice. */
  readonly partyId: string;
  readonly startTime: number;
  readonly stopTime: number | null;
  readonly areaName: string | null;
  /** The area number on the count sheet; null when no area was active. */
  readonly areaCode: string | null;
  readonly circleCode: string | null;
  /** People in the party, entered by the counter. */
  readonly participants: number;
  /** Runs of points recorded without a break; the space between two runs is a gap. */
  readonly tracks: readonly (readonly RoutePoint[])[];
  /** Later corrections win over earlier ones. */
  readonly corrections: readonly ModeCorrection[];
  /** In time order; only the last can still be open. */
  readonly pauses: readonly Pause[];
  /** The counter chose to count outside the count's area, until they are back in it. */
  readonly isCountingOutside: boolean;
  /** Null for a recorded count. A count with typed totals is stopped and has no route. */
  readonly typedTotals: TypedTotals | null;
}

export interface LocationFix extends RoutePoint {
  /** Meters */
  readonly accuracy: number;
}

export const SESSION_STORAGE_KEY = 'cbc_scout_session';
const SESSION_FORMAT_VERSION = 4;
const FIRST_SESSION_FORMAT_VERSION = 1;
const PAUSES_WITHOUT_REASON_FORMAT_VERSION = 2;
const COUNTING_OUTSIDE_FORMAT_VERSION = 3;
/** Fixes worse than this are too rough to trust for miles or for which side of an edge the counter is on. */
export const MAX_ACCURACY_M = 50;
const MIN_STEP_M = 20;
const EARTH_RADIUS_M = 6_371_000;
const COORDINATE_DECIMALS = 6;

export function isParticipantCount(value: number): boolean {
  return Number.isInteger(value) && value >= 1;
}

/** @returns the participant count one step up or down from `participants`, never below 1 */
export function steppedParticipants(participants: number, step: 1 | -1): number {
  return Math.max(1, participants + step);
}

export function startSession(
  startTime: number,
  area: SessionArea | null,
  partyId: string = crypto.randomUUID()
): CountSession {
  return {
    partyId,
    startTime,
    stopTime: null,
    areaName: area?.name ?? null,
    areaCode: area?.code ?? null,
    circleCode: area?.circleCode ?? null,
    participants: 1,
    tracks: [[]],
    corrections: [],
    pauses: [],
    isCountingOutside: false,
    typedTotals: null,
  };
}

export interface TypedEffort {
  readonly startTime: number;
  readonly stopTime: number;
  readonly participants: number;
  readonly totals: TypedTotals;
}

/** @returns a stopped count with the typed effort and no route */
export function typedSession(
  effort: TypedEffort,
  area: SessionArea | null,
  partyId: string = crypto.randomUUID()
): CountSession {
  return {
    ...startSession(effort.startTime, area, partyId),
    stopTime: effort.stopTime,
    participants: effort.participants,
    typedTotals: effort.totals,
  };
}

export function withCountingOutside(session: CountSession, isCountingOutside: boolean): CountSession {
  return session.isCountingOutside === isCountingOutside ? session : { ...session, isCountingOutside };
}

export function isRunning(session: CountSession | null): session is CountSession {
  return session !== null && session.stopTime === null;
}

export function isPaused(session: CountSession | null): boolean {
  return isRunning(session) && session.pauses.at(-1)?.end === null;
}

export function isRecording(session: CountSession | null): session is CountSession {
  return isRunning(session) && !isPaused(session);
}

/** @returns null unless the count is paused */
export function pauseReason(session: CountSession | null): PauseReason | null {
  if (!isRunning(session)) return null;
  const last = session.pauses.at(-1);
  return last && last.end === null ? last.reason : null;
}

function withLastPauseEnded(session: CountSession, end: number): CountSession {
  const last = session.pauses.at(-1);
  if (!last || last.end !== null) return session;
  const ended: Pause = { ...last, end: Math.max(last.start, end) };
  return { ...session, pauses: [...session.pauses.slice(0, -1), ended] };
}

/** Stops a running or paused count; a paused count's pause ends at the stop. */
export function stopSession(session: CountSession, stopTime: number): CountSession {
  return session.stopTime === null ? { ...withLastPauseEnded(session, stopTime), stopTime } : session;
}

/**
 * Stops hours and route recording until `resumeSession`; the route after the pause starts a new track.
 * @param time may be in the past: points recorded from then on are dropped
 */
export function pauseSession(session: CountSession, time: number, reason: PauseReason = 'counter'): CountSession {
  if (!isRecording(session)) return session;
  const start = Math.max(time, session.startTime, session.pauses.at(-1)?.end ?? time);
  const kept = session.tracks.map((track) => track.filter((point) => point.time < start)).filter((track) => track.length > 0);
  return { ...session, tracks: [...kept, []], pauses: [...session.pauses, { start, end: null, reason }] };
}

export function resumeSession(session: CountSession, time: number): CountSession {
  return isPaused(session) ? withLastPauseEnded(session, time) : session;
}

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/** Great-circle distance in meters. */
export function metersBetween(a: Pick<RoutePoint, 'lng' | 'lat'>, b: Pick<RoutePoint, 'lng' | 'lat'>): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRadians(a.lat)) * Math.cos(toRadians(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

function lastPoint(session: CountSession): RoutePoint | null {
  for (let index = session.tracks.length - 1; index >= 0; index -= 1) {
    const point = session.tracks[index].at(-1);
    if (point) return point;
  }
  return null;
}

/**
 * Adds a fix to the current track. Rough fixes, fixes no newer than the last point, and moves smaller than the fix's
 * own accuracy are dropped, so standing still adds no miles.
 * @returns the same session when the fix is dropped
 */
export function withFix(session: CountSession, fix: LocationFix): CountSession {
  if (!isRecording(session) || fix.accuracy > MAX_ACCURACY_M || fix.time < session.startTime) return session;
  const lastPause = session.pauses.at(-1);
  if (lastPause && lastPause.end !== null && fix.time < lastPause.end) return session;
  const previous = lastPoint(session);
  if (previous && fix.time <= previous.time) return session;
  const track = session.tracks.at(-1) ?? [];
  const trackEnd = track.at(-1);
  if (trackEnd && metersBetween(trackEnd, fix) < Math.max(MIN_STEP_M, fix.accuracy)) return session;
  const point: RoutePoint = { lng: fix.lng, lat: fix.lat, time: fix.time };
  return { ...session, tracks: [...session.tracks.slice(0, -1), [...track, point]] };
}

/** Ends the current track so the next fix starts a new one after a gap. */
export function withBreak(session: CountSession): CountSession {
  if (!isRunning(session) || session.tracks.at(-1)?.length === 0) return session;
  return { ...session, tracks: [...session.tracks, []] };
}

export function withCorrection(session: CountSession, correction: ModeCorrection): CountSession {
  return { ...session, corrections: [...session.corrections, correction] };
}

/** Sets the mode from `time` on, over speed detection, until another choice or correction. */
export function withModeFrom(session: CountSession, time: number, mode: TravelMode): CountSession {
  return isRunning(session) ? withCorrection(session, { from: time, to: null, mode }) : session;
}

/** @returns the same session when the count is not a whole number of at least 1 */
export function withParticipants(session: CountSession, participants: number): CountSession {
  return isParticipantCount(participants) ? { ...session, participants } : session;
}

type StoredPoint = readonly [lng: number, lat: number, time: number];

interface StoredSession {
  readonly version: number;
  readonly partyId: string;
  readonly startTime: number;
  readonly stopTime: number | null;
  readonly areaName: string | null;
  readonly areaCode: string | null;
  readonly circleCode: string | null;
  readonly participants: number;
  readonly tracks: readonly (readonly StoredPoint[])[];
  readonly corrections: readonly ModeCorrection[];
  readonly pauses: readonly Pause[];
  readonly isCountingOutside: boolean;
  readonly typedTotals: TypedTotals | null;
}

function roundCoordinate(value: number): number {
  return Number(value.toFixed(COORDINATE_DECIMALS));
}

function toStored(session: CountSession): StoredSession {
  return {
    version: SESSION_FORMAT_VERSION,
    partyId: session.partyId,
    startTime: session.startTime,
    stopTime: session.stopTime,
    areaName: session.areaName,
    areaCode: session.areaCode,
    circleCode: session.circleCode,
    participants: session.participants,
    tracks: session.tracks.map((track) =>
      track.map((point): StoredPoint => [roundCoordinate(point.lng), roundCoordinate(point.lat), point.time])
    ),
    corrections: session.corrections,
    pauses: session.pauses,
    isCountingOutside: session.isCountingOutside,
    typedTotals: session.typedTotals,
  };
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function readPoint(value: unknown): RoutePoint | null {
  if (!Array.isArray(value) || value.length !== 3 || !value.every(isFiniteNumber)) return null;
  const [lng, lat, time] = value;
  return { lng, lat, time };
}

function readTrack(value: unknown): RoutePoint[] | null {
  if (!Array.isArray(value)) return null;
  const points = value.map(readPoint);
  return points.every((point) => point !== null) ? points : null;
}

function isFiniteNumberOrNull(value: unknown): value is number | null {
  return value === null || isFiniteNumber(value);
}

function readCorrection(value: unknown): ModeCorrection | null {
  if (!isRecord(value) || !isFiniteNumber(value.from) || !isFiniteNumberOrNull(value.to)) return null;
  if (value.mode !== 'foot' && value.mode !== 'car') return null;
  return { from: value.from, to: value.to, mode: value.mode };
}

function isPauseReason(value: unknown): value is PauseReason {
  return value === 'counter' || value === 'left-area';
}

function readPause(value: unknown, hasReason: boolean): Pause | null {
  if (!isRecord(value) || !isFiniteNumber(value.start) || !isFiniteNumberOrNull(value.end)) return null;
  if (!hasReason) return { start: value.start, end: value.end, reason: 'counter' };
  return isPauseReason(value.reason) ? { start: value.start, end: value.end, reason: value.reason } : null;
}

/** @returns null unless every item reads */
function readList<T>(value: unknown, readItem: (item: unknown) => T | null): T[] | null {
  if (!Array.isArray(value)) return null;
  const items = value.map(readItem);
  return items.every((item) => item !== null) ? items : null;
}

function isTextOrNull(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

type PartyDetails = Pick<CountSession, 'partyId' | 'areaName' | 'areaCode' | 'circleCode' | 'participants'>;

function readPartyDetails(value: Record<string, unknown>): PartyDetails | null {
  const { partyId, areaName, areaCode, circleCode, participants } = value;
  if (typeof partyId !== 'string' || partyId === '') return null;
  if (!isTextOrNull(areaName) || !isTextOrNull(areaCode) || !isTextOrNull(circleCode)) return null;
  if (!isFiniteNumber(participants) || !isParticipantCount(participants)) return null;
  return { partyId, areaName, areaCode, circleCode, participants };
}

function hasCountingOutside(value: Record<string, unknown>): boolean {
  return value.version === COUNTING_OUTSIDE_FORMAT_VERSION || value.version === SESSION_FORMAT_VERSION;
}

/** Version 1 has no pauses, and feeder hours CBC Scout no longer uses. Version 2 pauses were all the counter's. */
function storedPauses(value: Record<string, unknown>): Pause[] | null {
  if (value.version === FIRST_SESSION_FORMAT_VERSION) return [];
  if (value.version === PAUSES_WITHOUT_REASON_FORMAT_VERSION) return readList(value.pauses, (item) => readPause(item, false));
  if (!hasCountingOutside(value)) return null;
  return readList(value.pauses, (item) => readPause(item, true));
}

/** Versions before 3 have no choice to count outside. */
function storedIsCountingOutside(value: Record<string, unknown>): boolean | null {
  if (!hasCountingOutside(value)) return false;
  return typeof value.isCountingOutside === 'boolean' ? value.isCountingOutside : null;
}

function isAmount(value: unknown): value is number {
  return isFiniteNumber(value) && value >= 0;
}

function readTypedTotals(value: unknown): TypedTotals | null {
  if (!isRecord(value)) return null;
  const { carHours, footHours, carMiles, footMiles } = value;
  if (!isAmount(carHours) || !isAmount(footHours) || !isAmount(carMiles) || !isAmount(footMiles)) return null;
  return { carHours, footHours, carMiles, footMiles };
}

/** Versions before 4 have no typed totals. @returns null when the stored totals cannot be read */
function storedTypedTotals(value: Record<string, unknown>): { readonly typedTotals: TypedTotals | null } | null {
  if (value.version !== SESSION_FORMAT_VERSION || value.typedTotals === null) return { typedTotals: null };
  const typedTotals = readTypedTotals(value.typedTotals);
  return typedTotals && value.stopTime !== null ? { typedTotals } : null;
}

function fromStored(value: unknown): CountSession | null {
  if (!isRecord(value) || !isFiniteNumber(value.startTime)) return null;
  const { startTime, stopTime } = value;
  const details = readPartyDetails(value);
  if (!details || !isFiniteNumberOrNull(stopTime)) return null;
  const tracks = readList(value.tracks, readTrack);
  const corrections = readList(value.corrections, readCorrection);
  const pauses = storedPauses(value);
  const isCountingOutside = storedIsCountingOutside(value);
  const typed = storedTypedTotals(value);
  if (!tracks || !corrections || !pauses || isCountingOutside === null || !typed) return null;
  const readTracks = tracks.length > 0 ? tracks : [[]];
  return { startTime, stopTime, ...details, tracks: readTracks, corrections, pauses, isCountingOutside, ...typed };
}

export type StoredSessionRead =
  | { readonly status: 'none' }
  | { readonly status: 'unreadable' }
  | { readonly status: 'found'; readonly session: CountSession };

export function readCountSession(storage: KeyValueStorage): StoredSessionRead {
  const text = storage.getItem(SESSION_STORAGE_KEY);
  if (text === null) return { status: 'none' };
  try {
    const session = fromStored(JSON.parse(text));
    return session ? { status: 'found', session } : { status: 'unreadable' };
  } catch {
    return { status: 'unreadable' };
  }
}

/** @returns false when the browser blocks or fills storage */
export function writeCountSession(storage: KeyValueStorage, session: CountSession | null): boolean {
  try {
    if (session === null) storage.removeItem(SESSION_STORAGE_KEY);
    else storage.setItem(SESSION_STORAGE_KEY, JSON.stringify(toStored(session)));
    return true;
  } catch {
    return false;
  }
}

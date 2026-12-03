import { CIRCLES_WORKER_URL } from '@birdspotter/birding-core/audubonCircleList.ts';
import {
  EBIRD_DATA_LIFETIME_MS,
  isHotspot,
  isObservation,
  type EbirdHotspot,
  type EbirdObservation,
} from '@birdspotter/birding-core/ebird.ts';
import { readTodaysCopy, saveTodaysCopy } from '@birdspotter/birding-core/ebirdCache.ts';
import { FETCH_TIMEOUT_MS, isRecord, isRequestFailure } from '@birdspotter/birding-core/http.ts';
import type { NearbyData } from '@birdspotter/birding-core/useNearbyData.ts';

/** The circles service reads eBird this many days back for its copy. */
export const COUNT_DAY_COPY_BACK_DAYS = 7;

const NOT_SERVED_STATUS = 404;

/** eBird's lists for one count circle, read once on its count day by the CBC circles service. */
export interface CountDayCopy {
  /** When the service read eBird, in epoch milliseconds. */
  readonly fetchedAt: number;
  readonly hotspots: readonly EbirdHotspot[];
  readonly sightings: readonly EbirdObservation[];
  readonly notableSightings: readonly EbirdObservation[];
}

/** A copy, with when the phone saved it. */
export interface PhoneCopy {
  readonly copy: CountDayCopy;
  /** When the phone saved the copy, in epoch milliseconds. */
  readonly savedAt: number;
}

/** The CBC circles service could not be reached, failed, or sent a copy in another shape. */
export class CountDayCopyError extends Error {
  readonly status: number | null;

  constructor(status: number | null, cause?: unknown) {
    super('countDayCopy: the count day eBird copy could not be read.', { cause });
    this.status = status;
    this.name = 'CountDayCopyError';
  }
}

function copyUrl(circleCode: string): string {
  return `${CIRCLES_WORKER_URL}/ebird/${encodeURIComponent(circleCode)}`;
}

/** @returns the copy, or null when the body is not one */
export function parseCountDayCopy(body: unknown): CountDayCopy | null {
  if (!isRecord(body) || typeof body.fetchedAt !== 'string') return null;
  const fetchedAt = Date.parse(body.fetchedAt);
  const { hotspots, sightings, notableSightings } = body;
  if (!Number.isFinite(fetchedAt)) return null;
  if (!Array.isArray(hotspots) || !hotspots.every(isHotspot)) return null;
  if (!Array.isArray(sightings) || !sightings.every(isObservation)) return null;
  if (!Array.isArray(notableSightings) || !notableSightings.every(isObservation)) return null;
  return { fetchedAt, hotspots, sightings, notableSightings };
}

function isCountDayCopyBody(value: unknown): value is object {
  return parseCountDayCopy(value) !== null;
}

/**
 * Reads today's eBird copy for a count circle: the one saved on the phone in the last 6 hours, else the CBC circles
 * service's. The service sends one only for the circle it serves, and only on that circle's count date.
 * @returns the copy, or null when the service has none for this circle today
 * @throws CountDayCopyError when the service cannot be reached, fails, or sends something other than a copy
 */
export async function fetchCountDayCopy(circleCode: string): Promise<PhoneCopy | null> {
  const url = copyUrl(circleCode);
  const saved = readTodaysCopy(url, isCountDayCopyBody, EBIRD_DATA_LIFETIME_MS);
  const savedCopy = saved?.items.length === 1 ? parseCountDayCopy(saved.items[0]) : null;
  if (saved && savedCopy) return { copy: savedCopy, savedAt: saved.savedAt };
  const body = await requestCopy(url);
  if (body === null) return null;
  const copy = parseCountDayCopy(body);
  if (!copy) throw new CountDayCopyError(null);
  // eBird's terms allow observations a cache of 6 hours at most, the limit keyed responses keep too.
  saveTodaysCopy(url, [body], EBIRD_DATA_LIFETIME_MS, EBIRD_DATA_LIFETIME_MS);
  return { copy, savedAt: Date.now() };
}

function nextLocalMidnight(at: number): number {
  const day = new Date(at);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1).getTime();
}

/**
 * When to ask again after a read, as keyed eBird data is dropped once 6 hours old: a copy once that old or at local
 * midnight, whichever is first, and no copy at local midnight, when count day may have begun.
 * @param savedAt when the phone saved the copy, or null when the service had none
 * @param readAt when the read settled
 */
export function readAgainAt(savedAt: number | null, readAt: number): number {
  if (savedAt === null) return nextLocalMidnight(readAt);
  return Math.min(savedAt + EBIRD_DATA_LIFETIME_MS, nextLocalMidnight(savedAt));
}

/** @returns the parsed body, or null when the service has no copy */
async function requestCopy(url: string): Promise<unknown> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (res.status === NOT_SERVED_STATUS) return null;
    if (!res.ok) throw new CountDayCopyError(res.status);
    const body: unknown = await res.json();
    return body;
  } catch (err) {
    if (isRequestFailure(err)) throw new CountDayCopyError(null, err);
    throw err;
  }
}

const NO_HOTSPOTS: readonly EbirdHotspot[] = [];
const NO_SIGHTINGS: readonly EbirdObservation[] = [];

const LOADING_DATA: NearbyData = {
  regular: NO_SIGHTINGS,
  notable: NO_SIGHTINGS,
  hotspots: NO_HOTSPOTS,
  error: null,
  keyProblem: null,
  isLoading: true,
  hasNoSignal: false,
  sightingsFetchedAt: null,
  hotspotsFetchedAt: null,
  fetchSpeciesPlaces: null,
  refreshSightings: null,
};

/**
 * The lists the Sightings and Hotspots panels show from a count day copy. The copy holds no closer look, and the
 * places of one species and a refresh each need an eBird key, so neither is offered.
 * @param copy null while the copy is still being read
 */
export function countDayNearbyData(copy: CountDayCopy | null): NearbyData {
  if (!copy) return LOADING_DATA;
  return {
    ...LOADING_DATA,
    regular: copy.sightings,
    notable: copy.notableSightings,
    hotspots: copy.hotspots,
    isLoading: false,
    sightingsFetchedAt: copy.fetchedAt,
    hotspotsFetchedAt: copy.fetchedAt,
  };
}

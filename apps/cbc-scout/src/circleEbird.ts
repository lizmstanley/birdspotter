import { CBC_DATA_URL } from '@birdspotter/birding-core/audubonCircleList.ts';
import {
  EBIRD_DATA_LIFETIME_MS,
  isHotspot,
  isObservation,
  type EbirdHotspot,
  type EbirdObservation,
} from '@birdspotter/birding-core/ebird.ts';
import {
  readRecentCopy,
  readTodaysCopy,
  saveTodaysCopy,
  type SavedItems,
} from '@birdspotter/birding-core/ebirdCache.ts';
import { FETCH_TIMEOUT_MS, isRecord, isRequestFailure } from '@birdspotter/birding-core/http.ts';
import { lifetimeEnd, nextLocalMidnight } from '@birdspotter/birding-core/nearbyRefresh.ts';
import type { NearbyData } from '@birdspotter/birding-core/useNearbyData.ts';

/** The CBC data server's eBird lists reach this many days back. */
export const CIRCLE_EBIRD_BACK_DAYS = 7;

const NOT_SERVED_STATUS = 404;

/** eBird's lists for one count circle, from the CBC data server. */
export interface CircleEbird {
  /** When the server read eBird, in epoch milliseconds. */
  readonly fetchedAt: number;
  readonly hotspots: readonly EbirdHotspot[];
  readonly sightings: readonly EbirdObservation[];
  readonly notableSightings: readonly EbirdObservation[];
}

/** A circle's eBird lists, with when the phone saved them. */
export interface SavedCircleEbird {
  readonly lists: CircleEbird;
  /** When the phone saved the lists, in epoch milliseconds. */
  readonly savedAt: number;
  /** The server could not be reached, so these are saved lists past their usual 6 hours. */
  readonly isNoSignalCopy: boolean;
}

/** The CBC data server could not be reached, failed, or sent lists in another shape. */
export class CircleEbirdError extends Error {
  readonly status: number | null;

  constructor(status: number | null, cause?: unknown) {
    super("circleEbird: the circle's eBird lists could not be read.", {
      cause,
    });
    this.status = status;
    this.name = 'CircleEbirdError';
  }
}

function circleEbirdUrl(circleCode: string): string {
  return `${CBC_DATA_URL}/ebird/${encodeURIComponent(circleCode)}`;
}

/** @returns the lists, or null when the body is not a circle's eBird lists */
export function parseCircleEbird(body: unknown): CircleEbird | null {
  if (!isRecord(body) || typeof body.fetchedAt !== 'string') return null;
  const fetchedAt = Date.parse(body.fetchedAt);
  const { hotspots, sightings, notableSightings } = body;
  if (!Number.isFinite(fetchedAt)) return null;
  if (!Array.isArray(hotspots) || !hotspots.every(isHotspot)) return null;
  if (!Array.isArray(sightings) || !sightings.every(isObservation)) return null;
  if (!Array.isArray(notableSightings) || !notableSightings.every(isObservation)) return null;
  return { fetchedAt, hotspots, sightings, notableSightings };
}

function isCircleEbirdBody(value: unknown): value is object {
  return parseCircleEbird(value) !== null;
}

function savedCircleEbird(saved: SavedItems<object> | null, isNoSignalCopy: boolean): SavedCircleEbird | null {
  const lists = saved?.items.length === 1 ? parseCircleEbird(saved.items[0]) : null;
  return saved && lists ? { lists, savedAt: saved.savedAt, isNoSignalCopy } : null;
}

/**
 * Reads a count circle's eBird lists: the ones saved on the phone in the last 6 hours, else the CBC data server's.
 * The server sends lists only for the circles it serves, on any day of the year.
 * @param holdDate a local date, as YYYY-MM-DD, whose saved lists stand in at any age when the server cannot be reached;
 *   null for none
 * @returns the lists, or null when the server has none for this circle
 * @throws CircleEbirdError when the server fails, sends something other than the lists, or cannot be reached with no
 *   saved lists to stand in
 */
export async function fetchCircleEbird(circleCode: string, holdDate: string | null): Promise<SavedCircleEbird | null> {
  const url = circleEbirdUrl(circleCode);
  const saved = savedCircleEbird(readTodaysCopy(url, isCircleEbirdBody, EBIRD_DATA_LIFETIME_MS), false);
  if (saved) return saved;
  let body: unknown;
  try {
    body = await requestCircleEbird(url);
  } catch (err) {
    const held =
      err instanceof CircleEbirdError && err.status === null
        ? savedCircleEbird(readRecentCopy(url, isCircleEbirdBody, EBIRD_DATA_LIFETIME_MS, holdDate), true)
        : null;
    if (held) return held;
    throw err;
  }
  if (body === null) return null;
  const lists = parseCircleEbird(body);
  if (!lists) throw new CircleEbirdError(null);
  // Kept 6 hours at most, the freshness limit keyed responses keep too, or on the hold date the whole day.
  saveTodaysCopy(url, [body], EBIRD_DATA_LIFETIME_MS, holdDate, EBIRD_DATA_LIFETIME_MS);
  return { lists, savedAt: Date.now(), isNoSignalCopy: false };
}

/**
 * When to ask again after a read, as eBird data is dropped once 6 hours old: saved lists once that old or at local
 * midnight, whichever is first, and after no lists, at local midnight. Lists held with no signal are asked for again
 * when they leave the screen.
 * @param saved the lists read, or null when the server had none
 * @param readAt when the read settled
 * @param holdDate see `fetchCircleEbird`
 */
export function readAgainAt(saved: SavedCircleEbird | null, readAt: number, holdDate: string | null): number {
  if (saved === null) return nextLocalMidnight(readAt);
  if (saved.isNoSignalCopy) return lifetimeEnd(saved.savedAt, holdDate);
  return Math.min(saved.savedAt + EBIRD_DATA_LIFETIME_MS, nextLocalMidnight(saved.savedAt));
}

/** @returns the parsed body, or null when the server has no lists for the circle */
async function requestCircleEbird(url: string): Promise<unknown> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (res.status === NOT_SERVED_STATUS) return null;
    if (!res.ok) throw new CircleEbirdError(res.status);
    const body: unknown = await res.json();
    return body;
  } catch (err) {
    if (isRequestFailure(err)) throw new CircleEbirdError(null, err);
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
 * The lists the Sightings and Hotspots panels show from a circle's eBird lists. They hold no closer look, and the
 * places of one species and a refresh each need an eBird key, so neither is offered.
 * @param lists null while the lists are still being read
 * @param hasNoSignal the lists are held because the server could not be reached
 */
export function circleEbirdNearbyData(lists: CircleEbird | null, hasNoSignal = false): NearbyData {
  if (!lists) return LOADING_DATA;
  return {
    ...LOADING_DATA,
    hasNoSignal,
    regular: lists.sightings,
    notable: lists.notableSightings,
    hotspots: lists.hotspots,
    isLoading: false,
    sightingsFetchedAt: lists.fetchedAt,
    hotspotsFetchedAt: lists.fetchedAt,
  };
}

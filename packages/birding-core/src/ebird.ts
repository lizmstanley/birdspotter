import type { EbirdHotspot, EbirdObservation } from '@lizmstanley/birding-schema/types';
import { circle } from '@turf/circle';
import { forgetRecentCopies, readRecentCopy, readTodaysCopy, saveTodaysCopy, type SavedItems } from './ebirdCache.ts';
import { isLatitude, isLongitude } from './coordinates.ts';
import { KM_PER_MILE } from './distanceUnit.ts';
import {
  EbirdKeyRejectedError,
  EbirdKeyUnsendableError,
  EbirdRequestError,
  EbirdUnreachableError,
  UnexpectedResponseError,
  type EbirdEndpoint,
} from './errors.ts';
import { FETCH_TIMEOUT_MS, isRecord } from './http.ts';

export const EBIRD_SITE_URL = 'https://ebird.org';
export const EBIRD_TERMS_URL = 'https://www.birds.cornell.edu/home/ebird-api-terms-of-use/';
const EBIRD_KEY_REQUEST_URL = 'https://ebird.org/api/keygen';

const EBIRD_KEY_REJECTED_STATUS = 403;

export type { EbirdHotspot, EbirdObservation };

/** How long eBird data is shown with a signal, so the sightings shown stay fresh. */
export const EBIRD_DATA_LIFETIME_MS = 6 * 60 * 60 * 1000;

/**
 * eBird's key request form, filled in from the address. The names and values are that form's own fields.
 * Keep the word "sightings" out of it: eBird then skips its sign-in page and shows a signed-out person an error.
 */
export function ebirdKeyRequestUrl(appName: string): string {
  const fields = new URLSearchParams([
    ['title', appName],
    ['description', `Personal use of ${appName}, a free web app, to see recent eBird reports and hotspots.`],
    ['projectType', 'General'],
    ['useCases', 'web'],
    ['useCases', 'personal'],
    ['acceptTermsOfUse', 'true'],
  ]);
  return `${EBIRD_KEY_REQUEST_URL}?${fields}`;
}

export function buildCirclePolygon(lng: number, lat: number, radiusMiles: number) {
  return circle([lng, lat], radiusMiles, {
    steps: 96,
    units: 'miles',
  });
}

function hasStrings(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return keys.every((key) => typeof value[key] === 'string');
}

function hasNonEmptyStrings(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return keys.every((key) => typeof value[key] === 'string' && value[key] !== '');
}

function isOptional(value: unknown, type: 'boolean' | 'string'): boolean {
  return value === undefined || typeof value === type;
}

function isOptionalCount(value: unknown): boolean {
  return value === undefined || (typeof value === 'number' && Number.isInteger(value) && value >= 0);
}

export function isHotspot(value: unknown): value is EbirdHotspot {
  return (
    isRecord(value) &&
    hasNonEmptyStrings(value, ['locId']) &&
    hasStrings(value, ['locName']) &&
    isLatitude(value.lat) &&
    isLongitude(value.lng) &&
    isOptionalCount(value.numSpeciesAllTime) &&
    isOptional(value.latestObsDt, 'string')
  );
}

export function isObservation(value: unknown): value is EbirdObservation {
  return (
    isRecord(value) &&
    hasNonEmptyStrings(value, ['speciesCode', 'locId', 'subId']) &&
    hasStrings(value, ['comName', 'sciName', 'locName', 'obsDt']) &&
    isLatitude(value.lat) &&
    isLongitude(value.lng) &&
    isOptionalCount(value.howMany) &&
    isOptional(value.obsValid, 'boolean')
  );
}

/** A report is confirmed once eBird marks it valid; one still waiting for review is not. */
export function isConfirmedReport(observation: EbirdObservation): boolean {
  return observation.obsValid === true;
}

/** @returns the mark a notable report carries: confirmed by an eBird reviewer, or still waiting for review */
export function notableReportLabel(observation: EbirdObservation): string {
  return isConfirmedReport(observation) ? 'Notable, confirmed' : 'Notable';
}

export interface EbirdList<T> {
  readonly items: T[];
  /** When eBird sent the items, in epoch milliseconds. */
  readonly fetchedAt: number;
  /** True when eBird could not be reached, so the items are a saved copy. */
  readonly isNoSignalCopy: boolean;
}

/** A dropped or weak signal: `fetch` fails to connect, or the response does not arrive in time. */
function isNoSignal(err: unknown): boolean {
  return err instanceof TypeError || (err instanceof DOMException && err.name === 'TimeoutError');
}

function savedList<T>(saved: SavedItems<T>, isNoSignalCopy: boolean): EbirdList<T> {
  return { items: saved.items, fetchedAt: saved.savedAt, isNoSignalCopy };
}

/**
 * The browser's own header rule decides which characters a key may hold. `fetch` would reject the same key with a
 * `TypeError`, which looks like no signal.
 * @throws EbirdKeyUnsendableError when the key cannot be sent in a request header
 */
function ebirdKeyHeaders(apiKey: string): Headers {
  try {
    return new Headers({ 'X-eBirdApiToken': apiKey.trim() });
  } catch (err) {
    if (err instanceof TypeError) throw new EbirdKeyUnsendableError(err);
    throw err;
  }
}

export const UNSENDABLE_KEY_TEXT =
  "That key has a character an eBird key can't have, so it was not saved. Copy the key again from eBird.";

/** @returns whether the browser can send the key to eBird */
export function isSendableEbirdKey(apiKey: string): boolean {
  try {
    ebirdKeyHeaders(apiKey);
    return true;
  } catch (err) {
    if (err instanceof EbirdKeyUnsendableError) return false;
    throw err;
  }
}

async function requestEbirdList<T>(
  endpoint: EbirdEndpoint,
  url: string,
  headers: Headers,
  isItem: (value: unknown) => value is T
): Promise<T[]> {
  const res = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (res.status === EBIRD_KEY_REJECTED_STATUS) {
    // A copy saved under the earlier key must not stand in for this one when the signal drops.
    forgetRecentCopies(url);
    throw new EbirdKeyRejectedError(endpoint);
  }
  if (!res.ok) throw new EbirdRequestError(endpoint, res.status, await res.text());
  const body: unknown = await res.json();
  if (!Array.isArray(body) || !body.every(isItem)) throw new UnexpectedResponseError('ebird', endpoint);
  return body;
}

/** Delaware's three counties: the smallest eBird answer that needs a valid key and no location. */
const KEY_CHECK_URL = 'https://api.ebird.org/v2/ref/region/list/subnational2/US-DE?fmt=json';

interface EbirdRegion {
  code: string;
  name: string;
}

function isRegion(value: unknown): value is EbirdRegion {
  return isRecord(value) && hasStrings(value, ['code', 'name']);
}

/** `unchecked`: eBird could not be reached, or answered with an error that says nothing about the key. */
export type EbirdKeyCheck = 'accepted' | 'rejected' | 'unchecked';

/**
 * Asks eBird itself, never a saved copy, since a copy saved under another key would answer for this one.
 * @throws EbirdKeyUnsendableError when the key cannot be sent
 */
export async function checkEbirdKey(apiKey: string): Promise<EbirdKeyCheck> {
  const headers = ebirdKeyHeaders(apiKey);
  try {
    await requestEbirdList('key check', KEY_CHECK_URL, headers, isRegion);
    return 'accepted';
  } catch (err) {
    // No signal, an eBird outage, or an odd answer leaves the key unjudged, and the caller saves it anyway.
    return err instanceof EbirdKeyRejectedError ? 'rejected' : 'unchecked';
  }
}

/**
 * With no signal, falls back to a saved copy up to 6 hours old, whatever `maxAgeMs` is, including one saved before
 * midnight. On the hold date it falls back to that day's copy at any age. An eBird error response does not fall back.
 * @param holdDate a local date, as YYYY-MM-DD, whose copies stand in with no signal at any age; null for none
 * @throws EbirdKeyUnsendableError when the key cannot be sent, even when a saved copy exists
 * @throws EbirdUnreachableError with no signal and no such copy
 */
async function fetchEbirdList<T>(
  endpoint: EbirdEndpoint,
  url: string,
  apiKey: string,
  isItem: (value: unknown) => value is T,
  maxAgeMs: number | undefined,
  holdDate: string | null,
  lifetimeMs?: number
): Promise<EbirdList<T>> {
  const headers = ebirdKeyHeaders(apiKey);
  const saved = readTodaysCopy(url, isItem, maxAgeMs);
  if (saved) return savedList(saved, false);
  let items: T[];
  try {
    items = await requestEbirdList(endpoint, url, headers, isItem);
  } catch (err) {
    if (!isNoSignal(err)) throw err;
    const fallback = readRecentCopy(url, isItem, EBIRD_DATA_LIFETIME_MS, holdDate);
    if (fallback) return savedList(fallback, true);
    throw new EbirdUnreachableError(endpoint, err);
  }
  saveTodaysCopy(url, items, EBIRD_DATA_LIFETIME_MS, holdDate, lifetimeMs);
  return { items, fetchedAt: Date.now(), isNoSignalCopy: false };
}

function fetchObservations(
  endpoint: EbirdEndpoint,
  url: string,
  apiKey: string,
  maxAgeMs: number | undefined,
  holdDate: string | null
): Promise<EbirdList<EbirdObservation>> {
  const readAgeMs = Math.min(maxAgeMs ?? EBIRD_DATA_LIFETIME_MS, EBIRD_DATA_LIFETIME_MS);
  return fetchEbirdList(endpoint, url, apiKey, isObservation, readAgeMs, holdDate, EBIRD_DATA_LIFETIME_MS);
}

function searchDistanceKm(radiusMiles: number): string {
  return Math.min(50, Math.max(1, radiusMiles * KM_PER_MILE)).toFixed(2);
}

/**
 * @param maxAgeMs how old a saved copy may be; omitted, any copy saved today is used
 * @param holdDate a local date, as YYYY-MM-DD, whose copies stand in with no signal at any age; null for none
 */
export async function fetchHotspotsInCircle(
  apiKey: string,
  lat: number,
  lng: number,
  radiusMiles: number,
  maxAgeMs?: number,
  holdDate: string | null = null
): Promise<EbirdList<EbirdHotspot>> {
  const url =
    `https://api.ebird.org/v2/ref/hotspot/geo?lat=${encodeURIComponent(lat)}` +
    `&lng=${encodeURIComponent(lng)}&dist=${searchDistanceKm(radiusMiles)}&fmt=json`;
  return fetchEbirdList('hotspots', url, apiKey, isHotspot, maxAgeMs, holdDate);
}

export function ebirdChecklistUrl(subId: string): string {
  return `${EBIRD_SITE_URL}/checklist/${encodeURIComponent(subId)}`;
}

function clampedBackDays(backDays: number): number {
  return Math.min(30, Math.max(1, backDays));
}

function recentObservationsUrl(path: string, lat: number, lng: number, radiusMiles: number, backDays: number): string {
  return (
    `https://api.ebird.org/v2/data/obs/geo/${path}?lat=${encodeURIComponent(lat)}` +
    `&lng=${encodeURIComponent(lng)}&dist=${searchDistanceKm(radiusMiles)}&back=${clampedBackDays(backDays)}`
  );
}

export function recentSightingsUrl(
  lat: number,
  lng: number,
  radiusMiles: number,
  backDays = 7
): string {
  return `${recentObservationsUrl('recent', lat, lng, radiusMiles, backDays)}&fmt=json`;
}

/**
 * Uses `detail=simple` so each report has the same fields as a regular sighting, and
 * includes reports still waiting for review.
 */
export function recentNotableSightingsUrl(
  lat: number,
  lng: number,
  radiusMiles: number,
  backDays = 7
): string {
  return `${recentObservationsUrl('recent/notable', lat, lng, radiusMiles, backDays)}&detail=simple&includeProvisional=true&fmt=json`;
}

/** Leaves out reports still waiting for review, as the regular sightings do. */
export function recentSpeciesSightingsUrl(
  speciesCode: string,
  lat: number,
  lng: number,
  radiusMiles: number,
  backDays: number
): string {
  return `${recentObservationsUrl(`recent/${encodeURIComponent(speciesCode)}`, lat, lng, radiusMiles, backDays)}&fmt=json`;
}

/** Leaves out reports still waiting for review, as the regular sightings do. */
export function recentPlaceSightingsUrl(locId: string, backDays: number): string {
  return `https://api.ebird.org/v2/data/obs/${encodeURIComponent(locId)}/recent?back=${clampedBackDays(backDays)}&fmt=json`;
}

/**
 * @param maxAgeMs how old a saved copy may be, at most 6 hours; omitted, 6 hours
 * @param holdDate a local date, as YYYY-MM-DD, whose copies stand in with no signal at any age; null for none
 */
export async function fetchRecentSightingsInCircle(
  apiKey: string,
  lat: number,
  lng: number,
  radiusMiles: number,
  backDays = 7,
  maxAgeMs?: number,
  holdDate: string | null = null
): Promise<EbirdList<EbirdObservation>> {
  const url = recentSightingsUrl(lat, lng, radiusMiles, backDays);
  return fetchObservations('sightings', url, apiKey, maxAgeMs, holdDate);
}

/**
 * Reports eBird marks as rare or out of season for the region. Unlike regular sightings, every report of a species
 * is returned, not only the latest.
 * @param maxAgeMs how old a saved copy may be, at most 6 hours; omitted, 6 hours
 * @param holdDate a local date, as YYYY-MM-DD, whose copies stand in with no signal at any age; null for none
 */
export async function fetchRecentNotableSightingsInCircle(
  apiKey: string,
  lat: number,
  lng: number,
  radiusMiles: number,
  backDays = 7,
  maxAgeMs?: number,
  holdDate: string | null = null
): Promise<EbirdList<EbirdObservation>> {
  const url = recentNotableSightingsUrl(lat, lng, radiusMiles, backDays);
  return fetchObservations('notable sightings', url, apiKey, maxAgeMs, holdDate);
}

/**
 * The latest report of one species at each place, where the regular sightings hold only its latest report anywhere.
 * @param maxAgeMs how old a saved copy may be, at most 6 hours; omitted, 6 hours
 * @param holdDate a local date, as YYYY-MM-DD, whose copies stand in with no signal at any age; null for none
 */
export async function fetchRecentSpeciesSightingsInCircle(
  apiKey: string,
  speciesCode: string,
  lat: number,
  lng: number,
  radiusMiles: number,
  backDays: number,
  maxAgeMs?: number,
  holdDate: string | null = null
): Promise<EbirdList<EbirdObservation>> {
  const url = recentSpeciesSightingsUrl(speciesCode, lat, lng, radiusMiles, backDays);
  return fetchObservations('species sightings', url, apiKey, maxAgeMs, holdDate);
}

/**
 * The latest report of each species at one eBird place, such as a hotspot. A search over many places holds only each
 * species's latest report among all of them, so each place is fetched alone.
 * @param maxAgeMs how old a saved copy may be, at most 6 hours; omitted, 6 hours
 * @param holdDate a local date, as YYYY-MM-DD, whose copies stand in with no signal at any age; null for none
 */
export async function fetchRecentSightingsAtPlace(
  apiKey: string,
  locId: string,
  backDays: number,
  maxAgeMs?: number,
  holdDate: string | null = null
): Promise<EbirdList<EbirdObservation>> {
  return fetchObservations(
    'place sightings',
    recentPlaceSightingsUrl(locId, backDays),
    apiKey,
    maxAgeMs,
    holdDate
  );
}

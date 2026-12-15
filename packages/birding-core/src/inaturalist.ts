import { isLatitude, isLongitude } from './coordinates.ts';
import { KM_PER_MILE } from './distanceUnit.ts';
import { EBIRD_DATA_LIFETIME_MS } from './ebird.ts';
import { localDate, readRecentCopy, readTodaysCopy, saveTodaysCopy, type SavedItems } from './ebirdCache.ts';
import { InatBusyError, InatRequestError, InatUnreachableError, UnexpectedResponseError } from './errors.ts';
import { FETCH_TIMEOUT_MS, isRecord } from './http.ts';
import type { Place } from './nearby.ts';
import { sightingAgeText } from './sightingAge.ts';

export const INATURALIST_SITE_URL = 'https://www.inaturalist.org';
const OBSERVATIONS_URL = 'https://api.inaturalist.org/v1/observations';

/** The most observations one request returns; iNaturalist allows no more per page. */
export const INAT_PAGE_SIZE = 200;
/** A public position less exact than this would put a sighting on the wrong side of a count area or a lake. */
const COARSE_ACCURACY_METERS = 1000;
const TOO_MANY_REQUESTS_STATUS = 429;
const DEFAULT_PAUSE_MS = 60 * 1000;
/** Shared by every tab of every app on the site, since iNaturalist counts requests per IP address. */
const PAUSE_STORAGE_KEY = 'cbc_inat_pause_until';
/** A species and the ranks below it; a feral pigeon, for one, is a variety. */
const SPECIES_RANKS: ReadonlySet<string> = new Set(['species', 'subspecies', 'variety', 'form']);

/** One research-grade iNaturalist bird observation, with what the lists show and its credit. */
export interface InatSighting extends Place {
  readonly id: number;
  /** The species' scientific name; a subspecies is cut to its species. */
  readonly sciName: string;
  readonly comName: string;
  /** The place as the observer named it, or an empty string when they named none. */
  readonly locName: string;
  /** The phone's local date and time, as eBird's `YYYY-MM-DD HH:mm`, or `YYYY-MM-DD` with no time observed. */
  readonly obsDt: string;
  /** The observer's iNaturalist login. */
  readonly observer: string;
  /** The observation's license code, such as `cc-by-nc`, or null for all rights reserved. */
  readonly licenseCode: string | null;
}

/** What one search found, as saved: the sightings kept, and how many observations iNaturalist matched in all. */
interface InatPage {
  readonly totalResults: number;
  readonly sightings: readonly InatSighting[];
}

export interface InatList {
  readonly sightings: readonly InatSighting[];
  /** True when iNaturalist matched more observations than one request returns, so older ones are left out. */
  readonly isCut: boolean;
  /** When iNaturalist sent the sightings, in epoch milliseconds. */
  readonly fetchedAt: number;
  /** True when iNaturalist could not be reached, so the sightings are a saved copy. */
  readonly isNoSignalCopy: boolean;
}

export function inatObservationUrl(id: number): string {
  return `${INATURALIST_SITE_URL}/observations/${id}`;
}

/** @returns the license as people read it, such as "CC BY-NC" or "all rights reserved" */
export function licenseText(licenseCode: string | null): string {
  if (licenseCode === null) return 'all rights reserved';
  const [first, ...rest] = licenseCode.toUpperCase().split('-');
  return rest.length === 0 ? first : `${first} ${rest.join('-')}`;
}

/** The observer and the license, which every iNaturalist sighting shown carries. */
export function inatCreditText(sighting: Pick<InatSighting, 'observer' | 'licenseCode'>): string {
  return `by ${sighting.observer}, ${licenseText(sighting.licenseCode)}`;
}

/** @returns the place and how long ago, or how long ago alone when the observer named no place */
export function inatReportText(sighting: Pick<InatSighting, 'locName' | 'obsDt'>, now: Date): string {
  const age = sightingAgeText(sighting.obsDt, now) ?? sighting.obsDt;
  return sighting.locName === '' ? age : `${sighting.locName}, ${age}`;
}

function daysBefore(now: Date, days: number): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - days);
}

/**
 * @param now the moment the days back count from
 * @returns the search address: research-grade birds with open locations in the circle, newest first
 */
export function inatSightingsUrl(lat: number, lng: number, radiusMiles: number, backDays: number, now: Date): string {
  const params = new URLSearchParams({
    iconic_taxa: 'Aves',
    quality_grade: 'research',
    geoprivacy: 'open',
    taxon_geoprivacy: 'open',
    lat: String(lat),
    lng: String(lng),
    radius: (radiusMiles * KM_PER_MILE).toFixed(2),
    d1: localDate(daysBefore(now, backDays)),
    per_page: String(INAT_PAGE_SIZE),
    order_by: 'observed_on',
  });
  return `${OBSERVATIONS_URL}?${params.toString()}`;
}

function isOpenLocation(value: unknown): boolean {
  return value === null || value === undefined || value === 'open';
}

function isFineAccuracy(value: unknown): boolean {
  return value === null || value === undefined || (typeof value === 'number' && value <= COARSE_ACCURACY_METERS);
}

function speciesName(name: string): string {
  return name.split(' ').slice(0, 2).join(' ');
}

const pad = (value: number): string => String(value).padStart(2, '0');

function localDateTime(at: Date): string {
  return `${localDate(at)} ${pad(at.getHours())}:${pad(at.getMinutes())}`;
}

/** @returns the observed time in the phone's local time, or the observed date alone, or null when neither reads */
function observedAt(time: unknown, date: unknown): string | null {
  if (typeof time === 'string') {
    const at = new Date(time);
    if (!Number.isNaN(at.getTime())) return localDateTime(at);
  }
  return typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
}

function pointOf(geojson: unknown): Place | null {
  if (!isRecord(geojson) || !Array.isArray(geojson.coordinates)) return null;
  const [lng, lat]: unknown[] = geojson.coordinates;
  return isLatitude(lat) && isLongitude(lng) ? { lat, lng } : null;
}

function hasOpenFineLocation(raw: Record<string, unknown>): boolean {
  return (
    raw.obscured !== true &&
    isOpenLocation(raw.geoprivacy) &&
    isOpenLocation(raw.taxon_geoprivacy) &&
    isFineAccuracy(raw.public_positional_accuracy)
  );
}

/**
 * @returns the observation as the lists show it, or null for one the lists leave out: a hidden or coarse location,
 *   a taxon above species, or a record missing what the lists or the credit need
 */
export function sightingFromObservation(raw: unknown): InatSighting | null {
  if (!isRecord(raw) || typeof raw.id !== 'number' || !hasOpenFineLocation(raw)) return null;
  const { taxon, user } = raw;
  if (!isRecord(taxon) || typeof taxon.name !== 'string' || !SPECIES_RANKS.has(String(taxon.rank))) return null;
  if (!isRecord(user) || typeof user.login !== 'string' || user.login === '') return null;
  const point = pointOf(raw.geojson);
  const obsDt = observedAt(raw.time_observed_at, raw.observed_on);
  if (!point || obsDt === null) return null;
  const sciName = speciesName(taxon.name);
  return {
    id: raw.id,
    sciName,
    comName: typeof taxon.preferred_common_name === 'string' ? taxon.preferred_common_name : sciName,
    locName: typeof raw.place_guess === 'string' ? raw.place_guess : '',
    obsDt,
    observer: user.login,
    licenseCode: typeof raw.license_code === 'string' ? raw.license_code : null,
    ...point,
  };
}

function isInatSighting(value: unknown): value is InatSighting {
  return (
    isRecord(value) &&
    typeof value.id === 'number' &&
    ['sciName', 'comName', 'locName', 'obsDt', 'observer'].every((key) => typeof value[key] === 'string') &&
    (value.licenseCode === null || typeof value.licenseCode === 'string') &&
    isLatitude(value.lat) &&
    isLongitude(value.lng)
  );
}

function isInatPage(value: unknown): value is InatPage {
  return (
    isRecord(value) &&
    typeof value.totalResults === 'number' &&
    Array.isArray(value.sightings) &&
    value.sightings.every(isInatSighting)
  );
}

function browserStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** @returns when iNaturalist's last asked-for pause ends, in epoch milliseconds, or 0 for none */
function pauseEnd(): number {
  try {
    const saved = Number(browserStorage()?.getItem(PAUSE_STORAGE_KEY) ?? 0);
    return Number.isFinite(saved) ? saved : 0;
  } catch {
    return 0;
  }
}

/** @returns the pause iNaturalist asked for, from its `Retry-After` seconds, or a minute when it names none */
export function pauseMs(retryAfter: string | null): number {
  const seconds = Number(retryAfter);
  return retryAfter !== null && retryAfter.trim() !== '' && Number.isFinite(seconds) && seconds > 0
    ? seconds * 1000
    : DEFAULT_PAUSE_MS;
}

function startPause(until: number): void {
  try {
    browserStorage()?.setItem(PAUSE_STORAGE_KEY, String(until));
  } catch {
    // Blocked storage keeps no pause; the refresh timer still spaces requests out.
  }
}

function listFrom(saved: SavedItems<InatPage>, isNoSignalCopy: boolean): InatList | null {
  const [page] = saved.items;
  if (!page) return null;
  return {
    sightings: page.sightings,
    isCut: page.totalResults > INAT_PAGE_SIZE,
    fetchedAt: saved.savedAt,
    isNoSignalCopy,
  };
}

/** A dropped or weak signal: `fetch` fails to connect, or the response does not arrive in time. */
function isNoSignal(err: unknown): boolean {
  return err instanceof TypeError || (err instanceof DOMException && err.name === 'TimeoutError');
}

function copyOrThrow(copy: InatList | null, err: Error): InatList {
  if (copy) return copy;
  throw err;
}

/**
 * @throws InatBusyError when iNaturalist answers that it wants fewer requests
 * @throws InatRequestError for another error status
 * @throws UnexpectedResponseError when the answer is not an observations page
 */
async function requestPage(url: string): Promise<InatPage> {
  const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (res.status === TOO_MANY_REQUESTS_STATUS) {
    const until = Date.now() + pauseMs(res.headers.get('Retry-After'));
    startPause(until);
    throw new InatBusyError(until);
  }
  if (!res.ok) throw new InatRequestError(res.status);
  const body: unknown = await res.json();
  if (!isRecord(body) || typeof body.total_results !== 'number' || !Array.isArray(body.results)) {
    throw new UnexpectedResponseError('inaturalist', 'observations');
  }
  const sightings = body.results.map(sightingFromObservation).filter((sighting) => sighting !== null);
  return { totalResults: body.total_results, sightings };
}

/**
 * Recent research-grade bird observations in a circle, newest first, saved and timed as eBird's sightings are: with no
 * signal, or while iNaturalist's asked-for pause lasts, a saved copy up to 6 hours old stands in, and on the hold date
 * that day's copy at any age.
 * @param maxAgeMs how old a saved copy may be, at most 6 hours; 0 to ask iNaturalist
 * @param holdDate a local date, as YYYY-MM-DD, whose copies stand in with no signal at any age; null for none
 * @throws InatBusyError during a pause with no saved copy to show
 * @throws InatUnreachableError with no signal and no saved copy
 */
export async function fetchInatSightings(
  lat: number,
  lng: number,
  radiusMiles: number,
  backDays: number,
  maxAgeMs: number,
  holdDate: string | null
): Promise<InatList> {
  const url = inatSightingsUrl(lat, lng, radiusMiles, backDays, new Date());
  // Saved under the search rather than the address, whose first date moves at midnight, so last evening's copy
  // still stands in after it.
  const copyKey = `inaturalist:${lat},${lng},${radiusMiles},${backDays}`;
  const saved = readTodaysCopy(copyKey, isInatPage, Math.min(maxAgeMs, EBIRD_DATA_LIFETIME_MS));
  const fresh = saved && listFrom(saved, false);
  if (fresh) return fresh;
  // A copy held past 6 hours on the hold date is only for no signal: shown during a pause as if fetched with a
  // signal, it would be past its lifetime and fetched again at once, over and over until the pause ends.
  const recentCopy = (isNoSignalCopy: boolean): InatList | null => {
    const recent = readRecentCopy(copyKey, isInatPage, EBIRD_DATA_LIFETIME_MS, isNoSignalCopy ? holdDate : null);
    return recent && listFrom(recent, isNoSignalCopy);
  };
  const pausedUntil = pauseEnd();
  if (Date.now() < pausedUntil) return copyOrThrow(recentCopy(false), new InatBusyError(pausedUntil));
  let page: InatPage;
  try {
    page = await requestPage(url);
  } catch (err) {
    if (err instanceof InatBusyError) return copyOrThrow(recentCopy(false), err);
    if (!isNoSignal(err)) throw err;
    return copyOrThrow(recentCopy(true), new InatUnreachableError(err));
  }
  saveTodaysCopy(copyKey, [page], EBIRD_DATA_LIFETIME_MS, holdDate, EBIRD_DATA_LIFETIME_MS);
  return {
    sightings: page.sightings,
    isCut: page.totalResults > INAT_PAGE_SIZE,
    fetchedAt: Date.now(),
    isNoSignalCopy: false,
  };
}

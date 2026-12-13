/**
 * The Bloomington count's microhabitat spots, read from bloomingtoncbc.org and kept on the device.
 * The site publishes the file; Scout reads only the format versions it knows, so a format change never breaks it.
 */
import { isLatitude, isLongitude } from '@birdspotter/birding-core/coordinates.ts';
import { FETCH_TIMEOUT_MS, isRecord, isRequestFailure } from '@birdspotter/birding-core/http.ts';
import type { SavedEntry } from './savedAreas.ts';

export const MICROHABITAT_URL = 'https://bloomingtoncbc.org/data/mnbl-microhabitats.json';
export const MICROHABITAT_CIRCLE_CODE = 'MNBL';
export const MICROHABITAT_FORMAT_VERSION = 1;

// Cache names never change once shipped. CBC Scout's service worker deletes only `cbc-scout-*` caches.
const CACHE_NAME = 'cbc-microhabitats';
const PRIVATE_ACCESS_TIER = 'private_outreach_candidate';

/** A bird to look for at a spot, with how the count day's weather and effort suit it. Empty text means the file gave none. */
export interface MicrohabitatTarget {
  readonly species: string;
  readonly weatherFit: string;
  readonly effortFit: string;
  readonly owlWindow: string;
  readonly tactic: string;
}

export interface MicrohabitatSpot {
  readonly id: string;
  /** The count area number the spot sits in, as the site writes it. */
  readonly area: string;
  readonly name: string;
  /** The kind's slug, such as `groundwater_seep`. */
  readonly microhabitat: string;
  readonly habitatLabel: string;
  readonly accessLabel: string;
  /** What the site's source says the place is, such as `MN DNR Spring (depression_water_table)`. */
  readonly detail: string;
  readonly accessNote: string;
  readonly weatherNote: string;
  readonly targets: readonly MicrohabitatTarget[];
  readonly lng: number;
  readonly lat: number;
}

export interface MicrohabitatSet {
  readonly forecastLabel: string;
  readonly attribution: string;
  readonly spots: readonly MicrohabitatSpot[];
}

export type MicrohabitatFormatProblem = 'json' | 'version' | 'circle' | 'fields' | 'spot';

export class MicrohabitatFormatError extends Error {
  readonly problem: MicrohabitatFormatProblem;
  /** The position in `spots` of the spot that failed, for a `spot` problem. */
  readonly spotIndex: number | null;

  constructor(problem: MicrohabitatFormatProblem, spotIndex: number | null = null, cause?: unknown) {
    super('microhabitats: the habitat spots file is not in a format CBC Scout reads.', { cause });
    this.name = 'MicrohabitatFormatError';
    this.problem = problem;
    this.spotIndex = spotIndex;
  }
}

export class MicrohabitatRequestError extends Error {
  /** The HTTP status, or null when the request never got an answer. */
  readonly status: number | null;

  constructor(status: number | null, cause?: unknown) {
    super('microhabitats: the habitat spots file could not be loaded.', { cause });
    this.name = 'MicrohabitatRequestError';
    this.status = status;
  }
}

export function isMicrohabitatCircle(circleCode: string): boolean {
  return circleCode.toUpperCase() === MICROHABITAT_CIRCLE_CODE;
}

/** @returns the area's spots for an area, matched on its area code, or every spot for a circle with no area */
export function spotsShownFor(set: MicrohabitatSet, entry: SavedEntry): readonly MicrohabitatSpot[] {
  if (entry.kind === 'circle') return set.spots;
  const areaCode = entry.data.areaCode.trim().toUpperCase();
  return set.spots.filter((spot) => spot.area.toUpperCase() === areaCode);
}

function isText(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

function isTextList(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

/** @returns the entry `index` points at, `none` for no index, or null for an index that is not one of the list's */
function listEntryOrNull<T>(list: readonly T[], index: unknown, none: T): T | null {
  if (index === undefined) return none;
  if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= list.length) return null;
  return list[index];
}

interface SharedLists {
  readonly targets: readonly MicrohabitatTarget[];
  readonly weatherNotes: readonly string[];
  readonly accessNotes: readonly string[];
}

function spotTargetsOrNull(lists: SharedLists, indexes: unknown): readonly MicrohabitatTarget[] | null {
  if (indexes === undefined) return [];
  if (!Array.isArray(indexes)) return null;
  const targets = indexes.map((index: unknown) => listEntryOrNull(lists.targets, index, null));
  return targets.every((target) => target !== null) ? targets : null;
}

/** @returns the text, '' for a field the file leaves out, or null for one that is not text */
function optionalTextOrNull(value: unknown): string | null {
  if (value === undefined) return '';
  return typeof value === 'string' ? value : null;
}

function targetOrNull(raw: unknown): MicrohabitatTarget | null {
  if (!isRecord(raw) || !isText(raw.species)) return null;
  const weatherFit = optionalTextOrNull(raw.weatherFit);
  const effortFit = optionalTextOrNull(raw.effortFit);
  const owlWindow = optionalTextOrNull(raw.owlWindow);
  const tactic = optionalTextOrNull(raw.tactic);
  if (weatherFit === null || effortFit === null || owlWindow === null || tactic === null) return null;
  return { species: raw.species, weatherFit, effortFit, owlWindow, tactic };
}

function targetsOrNull(raw: unknown): readonly MicrohabitatTarget[] | null {
  if (!Array.isArray(raw)) return null;
  const targets = raw.map(targetOrNull);
  return targets.every((target) => target !== null) ? targets : null;
}

/** @returns the spot with its shared list entries filled in, or null when a field is missing or malformed */
function spotOrNull(raw: unknown, lists: SharedLists): MicrohabitatSpot | null {
  if (!isRecord(raw)) return null;
  const { id, area, name, microhabitat, habitatLabel, accessLabel, lng, lat } = raw;
  if (!isText(id) || !isText(area) || !isText(name) || !isText(microhabitat)) return null;
  if (!isText(habitatLabel) || !isText(accessLabel) || !isLongitude(lng) || !isLatitude(lat)) return null;
  const detail = optionalTextOrNull(raw.detail);
  const accessNote = listEntryOrNull(lists.accessNotes, raw.an, '');
  const weatherNote = listEntryOrNull(lists.weatherNotes, raw.w, '');
  const targets = spotTargetsOrNull(lists, raw.t);
  if (detail === null || accessNote === null || weatherNote === null || targets === null) return null;
  return { id, area, name, microhabitat, habitatLabel, accessLabel, detail, accessNote, weatherNote, targets, lng, lat };
}

function parsedJson(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch (err) {
    if (err instanceof SyntaxError) throw new MicrohabitatFormatError('json', null, err);
    throw err;
  }
}

/**
 * Checks the file whole: one malformed spot fails it, so the last good copy stays rather than a partial one.
 * Spots whose access tier is private outreach are left out.
 * @throws MicrohabitatFormatError when the body is not a Bloomington spots file in a version CBC Scout reads
 */
export function parseMicrohabitats(body: string): MicrohabitatSet {
  const data = parsedJson(body);
  if (!isRecord(data)) throw new MicrohabitatFormatError('fields');
  if (data.schemaVersion !== MICROHABITAT_FORMAT_VERSION) throw new MicrohabitatFormatError('version');
  if (typeof data.circleCode !== 'string' || !isMicrohabitatCircle(data.circleCode)) {
    throw new MicrohabitatFormatError('circle');
  }
  const { forecastLabel, attribution, spots, weatherSummaries, accessNotes } = data;
  const targets = targetsOrNull(data.targets);
  if (typeof forecastLabel !== 'string' || !isText(attribution) || !Array.isArray(spots) || targets === null) {
    throw new MicrohabitatFormatError('fields');
  }
  if (!isTextList(weatherSummaries) || !isTextList(accessNotes)) throw new MicrohabitatFormatError('fields');
  const lists: SharedLists = { targets, weatherNotes: weatherSummaries, accessNotes };
  // A tap finds its spot by ID, so a repeated ID would open another spot's popup.
  const seenIds = new Set<string>();
  const shown = spots.flatMap((raw: unknown, index) => {
    if (isRecord(raw) && raw.accessTier === PRIVATE_ACCESS_TIER) return [];
    const spot = isRecord(raw) && isText(raw.accessTier) ? spotOrNull(raw, lists) : null;
    if (!spot || seenIds.has(spot.id)) throw new MicrohabitatFormatError('spot', index);
    seenIds.add(spot.id);
    return [spot];
  });
  return { forecastLabel, attribution, spots: shown };
}

interface SavedCopy {
  readonly body: string;
  readonly etag: string | null;
}

// Cache Storage is missing outside a secure context and can be refused (private browsing); the file then comes
// from the network each time.
async function readSavedCopy(): Promise<SavedCopy | null> {
  if (typeof caches === 'undefined') return null;
  try {
    const cached = await (await caches.open(CACHE_NAME)).match(MICROHABITAT_URL);
    return cached ? { body: await cached.text(), etag: cached.headers.get('ETag') } : null;
  } catch (err) {
    if (err instanceof DOMException) return null;
    throw err;
  }
}

async function saveCopy(copy: SavedCopy): Promise<void> {
  if (typeof caches === 'undefined') return;
  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (copy.etag) headers.set('ETag', copy.etag);
  try {
    await (await caches.open(CACHE_NAME)).put(MICROHABITAT_URL, new Response(copy.body, { headers }));
  } catch (err) {
    // A full or refused store only costs the next start a download.
    if (err instanceof DOMException) return;
    throw err;
  }
}

function savedSetOrNull(saved: SavedCopy | null): MicrohabitatSet | null {
  if (!saved) return null;
  try {
    return parseMicrohabitats(saved.body);
  } catch (err) {
    // A copy saved by an older CBC Scout can be in a version this one no longer reads.
    if (err instanceof MicrohabitatFormatError) return null;
    throw err;
  }
}

/**
 * A file that passes the checks replaces the saved copy; one that fails leaves it.
 * @param etag the saved copy's, or null to ask for the whole file
 * @param signal stops the request
 * @returns the new spots, or null when the saved copy is current
 * @throws MicrohabitatRequestError when the file cannot be loaded or the request was stopped
 * @throws MicrohabitatFormatError when the file fails the checks
 */
async function downloadMicrohabitats(etag: string | null, signal: AbortSignal): Promise<MicrohabitatSet | null> {
  // Joined by hand: `AbortSignal.any` is missing before iOS 17.4.
  const request = new AbortController();
  for (const source of [signal, AbortSignal.timeout(FETCH_TIMEOUT_MS)]) {
    source.addEventListener('abort', () => request.abort(source.reason), { once: true });
  }
  let res: Response;
  let body: string;
  try {
    res = await fetch(MICROHABITAT_URL, {
      headers: etag ? { 'If-None-Match': etag } : {},
      signal: request.signal,
    });
    if (res.status === 304 && etag) return null;
    if (!res.ok) throw new MicrohabitatRequestError(res.status);
    body = await res.text();
    signal.throwIfAborted();
  } catch (err) {
    if (isRequestFailure(err)) throw new MicrohabitatRequestError(null, err);
    throw err;
  }
  const set = parseMicrohabitats(body);
  await saveCopy({ body, etag: res.headers.get('ETag') });
  return set;
}

/**
 * Yields the saved copy at once, when there is one CBC Scout reads, then the file from the network when it is new
 * and passes the checks. A file that cannot be loaded or fails the checks yields nothing more, so the saved copy
 * stays.
 * @param signal stops the request; once aborted, nothing more is asked for or saved
 */
export async function* loadMicrohabitats(signal: AbortSignal): AsyncGenerator<MicrohabitatSet> {
  const saved = await readSavedCopy();
  const savedSet = savedSetOrNull(saved);
  if (savedSet) yield savedSet;
  if (signal.aborted) return;
  try {
    const fresh = await downloadMicrohabitats(savedSet ? (saved?.etag ?? null) : null, signal);
    if (fresh) yield fresh;
  } catch (err) {
    if (err instanceof MicrohabitatRequestError || err instanceof MicrohabitatFormatError) return;
    throw err;
  }
}

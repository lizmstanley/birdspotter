/**
 * Audubon's list of count circles, read from the CBC circles worker and kept on the device.
 * The worker's copy of https://cbc.audubon.org's list is refreshed by hand; the list holds no leader names or emails.
 */
import { isLatitude, isLongitude } from './coordinates.ts';
import { AudubonCircleListError } from './errors.ts';
import { FETCH_TIMEOUT_MS, isRecord, isRequestFailure } from './http.ts';

export const CIRCLES_WORKER_URL = 'https://nas-cbc-circles-worker.nas-cbc-circles-worker.workers.dev';

export interface ListedCircle {
  readonly code: string;
  readonly name: string;
  readonly state: string;
  readonly lat: number;
  readonly lng: number;
  readonly countDate: string | null;
}

interface SavedCopy {
  readonly body: string;
  readonly etag: string | null;
  readonly savedAt: number;
}

const LIST_URL = `${CIRCLES_WORKER_URL}/circles`;
// Cache names never change once shipped. CBC Scout's service worker deletes only `cbc-scout-*` caches.
const CACHE_NAME = 'cbc-circle-list';
const SAVED_AT_HEADER = 'X-Saved-At';
// The worker's list is refreshed by hand about once a year, before count season.
const REVALIDATE_AFTER_MS = 365 * 24 * 60 * 60 * 1000;

let pendingRefresh: Promise<void> | null = null;

/**
 * Reads the circle list from the device copy. A copy a year old is still returned at once, and a new one is
 * asked for in the background, so a weak signal never holds up a search.
 * @throws AudubonCircleListError when there is no device copy and the worker cannot supply the list
 */
export async function loadCircleList(now: number = Date.now()): Promise<readonly ListedCircle[]> {
  const saved = await readSavedCopy();
  if (!saved) return downloadList(null, now);
  const circles = parseCircleList(saved.body);
  if (isStale(saved, now)) refreshInBackground(saved, now);
  return circles;
}

// A saved time ahead of the clock means the clock was wrong when it was saved.
function isStale(saved: SavedCopy, now: number): boolean {
  return saved.savedAt > now || now - saved.savedAt >= REVALIDATE_AFTER_MS;
}

// A failed refresh keeps the copy and its saved time, so the next search tries again.
function refreshInBackground(saved: SavedCopy, now: number): void {
  if (pendingRefresh) return;
  pendingRefresh = downloadList(saved, now)
    .then(
      () => undefined,
      (err: unknown) => {
        if (!(err instanceof AudubonCircleListError)) throw err;
      }
    )
    .finally(() => {
      pendingRefresh = null;
    });
}

/**
 * @throws AudubonCircleListError when the worker cannot supply the list
 */
async function downloadList(saved: SavedCopy | null, now: number): Promise<readonly ListedCircle[]> {
  try {
    const res = await fetch(LIST_URL, {
      headers: saved?.etag ? { 'If-None-Match': saved.etag } : {},
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (res.status === 304 && saved) {
      await saveCopy({ ...saved, savedAt: now });
      return parseCircleList(saved.body);
    }
    if (!res.ok) throw new AudubonCircleListError(res.status);
    const body = await res.text();
    const circles = parseCircleList(body);
    await saveCopy({ body, etag: res.headers.get('ETag'), savedAt: now });
    return circles;
  } catch (err) {
    if (isRequestFailure(err)) throw new AudubonCircleListError(null, err);
    throw err;
  }
}

/**
 * @throws AudubonCircleListError when the body is not a list with at least one usable circle
 */
function parseCircleList(body: string): ListedCircle[] {
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch (err) {
    if (err instanceof SyntaxError) throw new AudubonCircleListError(null, err);
    throw err;
  }
  const circles = Array.isArray(data) ? data.flatMap((item) => listedCircleOrNull(item) ?? []) : [];
  if (circles.length === 0) throw new AudubonCircleListError(null);
  return circles;
}

function listedCircleOrNull(item: unknown): ListedCircle | null {
  if (!isRecord(item) || typeof item.abbreviation !== 'string' || !item.abbreviation.trim()) return null;
  const position = isRecord(item.position) ? item.position : {};
  const { latitude, longitude } = position;
  if (!isLatitude(latitude) || !isLongitude(longitude)) return null;
  const code = item.abbreviation.trim().toUpperCase();
  return {
    code,
    name: textOrNull(item.circleName) ?? code,
    state: textOrNull(item.stateProvinceId) ?? '',
    lat: Number(latitude.toFixed(5)),
    lng: Number(longitude.toFixed(5)),
    countDate: textOrNull(item.countDate),
  };
}

function textOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

// Cache Storage is missing outside a secure context and can be refused (private browsing); the list then comes
// from the worker each time.
async function readSavedCopy(): Promise<SavedCopy | null> {
  if (typeof caches === 'undefined') return null;
  try {
    const cached = await (await caches.open(CACHE_NAME)).match(LIST_URL);
    if (!cached) return null;
    const savedAt = Number(cached.headers.get(SAVED_AT_HEADER));
    if (!Number.isFinite(savedAt)) return null;
    return { body: await cached.text(), etag: cached.headers.get('ETag'), savedAt };
  } catch (err) {
    if (err instanceof DOMException) return null;
    throw err;
  }
}

async function saveCopy(copy: SavedCopy): Promise<void> {
  if (typeof caches === 'undefined') return;
  const headers = new Headers({ 'Content-Type': 'application/json', [SAVED_AT_HEADER]: String(copy.savedAt) });
  if (copy.etag) headers.set('ETag', copy.etag);
  try {
    await (await caches.open(CACHE_NAME)).put(LIST_URL, new Response(copy.body, { headers }));
  } catch (err) {
    // A full or refused store only costs the next start a download.
    if (err instanceof DOMException) return;
    throw err;
  }
}

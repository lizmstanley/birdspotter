import { EBIRD_DATA_LIFETIME_MS } from './ebird.ts';
import { localDate } from './ebirdCache.ts';

/** A failed fetch is most often a dropped signal, which comes back within minutes. */
export const RETRY_AFTER_ERROR_MS = 60 * 1000;

/** eBird rejected the key, or the key has a character that cannot be sent to eBird. */
export type KeyProblem = 'rejected' | 'unsendable';

export interface FetchOutcome {
  readonly error: string | null;
  /** A key problem fails the same way on every retry, so it waits a full refresh interval, not a minute. */
  readonly keyProblem: KeyProblem | null;
  /** eBird could not be reached; the list holds a saved copy, or nothing. */
  readonly hasNoSignal: boolean;
}

function isRetrySoon(outcome: FetchOutcome): boolean {
  return outcome.hasNoSignal || (outcome.error !== null && outcome.keyProblem === null);
}

/** @returns how long after a sightings fetch settles to fetch them again */
export function sightingsDelayMs(outcome: FetchOutcome, refreshMs: number): number {
  return isRetrySoon(outcome) ? RETRY_AFTER_ERROR_MS : refreshMs;
}

/**
 * Hotspots change rarely, so a loaded list waits for a new query or key.
 * @returns how long after a hotspots fetch settles to fetch them again, or null to wait
 */
export function hotspotsDelayMs(outcome: FetchOutcome, refreshMs: number): number | null {
  if (isRetrySoon(outcome)) return RETRY_AFTER_ERROR_MS;
  return outcome.keyProblem === null ? null : refreshMs;
}

/** @returns the start of the local day after the one holding `at`, in epoch milliseconds */
export function nextLocalMidnight(at: number): number {
  const day = new Date(at);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1).getTime();
}

/**
 * @param holdDate a local date, as YYYY-MM-DD, whose data stays to the day's end; null for none. Pass it only for data
 *   held with no signal.
 * @returns when data eBird sent at `fetchedAt` leaves the screen: 6 hours on, to keep sightings fresh, or the end of
 *   the hold date for data sent that day, whichever is later
 */
export function lifetimeEnd(fetchedAt: number, holdDate: string | null): number {
  const sixHoursOn = fetchedAt + EBIRD_DATA_LIFETIME_MS;
  if (holdDate === null || localDate(new Date(fetchedAt)) !== holdDate) return sixHoursOn;
  return Math.max(sixHoursOn, nextLocalMidnight(fetchedAt));
}

/** @returns the hold date for data held with no signal, else null, so data loaded with a signal keeps 6 hours */
export function holdDateWhen(hasNoSignal: boolean, holdDate: string | null): string | null {
  return hasNoSignal ? holdDate : null;
}

/** @returns whether data eBird sent at `fetchedAt` may still be shown at `now` */
export function isWithinLifetime(fetchedAt: number | null, now: number, holdDate: string | null): fetchedAt is number {
  return fetchedAt !== null && now < lifetimeEnd(fetchedAt, holdDate);
}

export interface Held<Data> {
  readonly data: Data;
  readonly fetchedAt: number | null;
}

/**
 * A dropped signal should not empty a list, but its data is shown only while fresh, and data fetched
 * under an earlier key is not shown after a key problem.
 * @param holdDate see `lifetimeEnd`; null unless the fetch failed for lack of signal
 * @returns the data held before a failed fetch, while within its lifetime, else null
 */
export function heldAfterFailure<Data>(
  last: Held<Data> | null,
  failedAt: number,
  hasKeyProblem: boolean,
  holdDate: string | null
): Held<Data> | null {
  if (hasKeyProblem || last === null || !isWithinLifetime(last.fetchedAt, failedAt, holdDate)) return null;
  return { data: last.data, fetchedAt: last.fetchedAt };
}

/**
 * A list is fetched again once its delay passes, or sooner when its data reaches the end of its lifetime, so data past
 * the lifetime is replaced or dropped.
 * @param delayMs from `sightingsDelayMs` or `hotspotsDelayMs`
 * @param fetchedAt when eBird sent the data held, or null when none is held
 * @param holdDate see `lifetimeEnd`; null unless the data held came with no signal
 * @returns when to fetch again, in epoch milliseconds, or null to wait for a new query or key
 */
export function fetchAgainAt(
  now: number,
  delayMs: number | null,
  fetchedAt: number | null,
  holdDate: string | null
): number | null {
  if (delayMs === null && fetchedAt === null) return null;
  const afterDelay = delayMs === null ? Infinity : now + delayMs;
  const atLifetimeEnd = fetchedAt === null ? Infinity : lifetimeEnd(fetchedAt, holdDate);
  return Math.min(afterDelay, atLifetimeEnd);
}

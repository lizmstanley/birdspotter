/**
 * Reads one circle's details (count date, visible leaders, center) from the CBC circles worker,
 * which reads the circle's Audubon page live. The worker sends only leaders Audubon shows publicly.
 * Leaders are for display only: never save them.
 */
import { isLatitude, isLongitude } from './coordinates.ts';
import { AudubonRequestError, AudubonUnreachableError } from './errors.ts';
import { CIRCLES_WORKER_URL } from './audubonCircleList.ts';
import { FETCH_TIMEOUT_MS, isRecord, isRequestFailure } from './http.ts';

export interface CircleLeader {
  readonly name: string;
  readonly email: string | null;
}

export interface AudubonCircleDetails {
  readonly code: string;
  readonly name: string;
  readonly stateProvince: string | null;
  readonly lat: number;
  readonly lng: number;
  readonly countDate: string | null;
  /** In Audubon's order; the first is usually the compiler. */
  readonly leaders: readonly CircleLeader[];
  readonly pageUrl: string;
}

const CIRCLE_CODE = /^[A-Z0-9]{2,8}$/;

export function audubonCirclePageUrl(code: string): string {
  return `https://cbc.audubon.org/en/join/circles/${code}`;
}

/**
 * @returns the circle's details, or null when the code is malformed or Audubon has no such circle
 * @throws AudubonRequestError when the request fails with a status other than 404, or the answer is not a circle
 * @throws AudubonUnreachableError when the request or its body fails or times out
 */
export async function fetchAudubonCircleDetails(code: string): Promise<AudubonCircleDetails | null> {
  const normalized = code.trim().toUpperCase();
  if (!CIRCLE_CODE.test(normalized)) return null;
  let res: Response;
  let body: unknown;
  try {
    res = await fetch(`${CIRCLES_WORKER_URL}/circles/${normalized}`, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (res.status === 404) return null;
    if (!res.ok) throw new AudubonRequestError(normalized, res.status);
    body = await res.json();
  } catch (err) {
    if (isRequestFailure(err)) throw new AudubonUnreachableError(normalized, err);
    throw err;
  }
  const details = readCircle(body, normalized);
  if (!details) throw new AudubonRequestError(normalized, res.status);
  return details;
}

function readCircle(value: unknown, code: string): AudubonCircleDetails | null {
  if (!isRecord(value) || value.code !== code || !isRecord(value.position)) return null;
  const { latitude, longitude } = value.position;
  if (!isLatitude(latitude) || !isLongitude(longitude)) return null;
  const leaders = Array.isArray(value.leaders) ? value.leaders.flatMap((item) => leaderOrNull(item) ?? []) : [];
  return {
    code,
    name: stringOrNull(value.name) ?? code,
    stateProvince: stringOrNull(value.stateProvinceId),
    lat: latitude,
    lng: longitude,
    countDate: stringOrNull(value.countDate),
    leaders,
    pageUrl: audubonCirclePageUrl(code),
  };
}

function leaderOrNull(value: unknown): CircleLeader | null {
  if (!isRecord(value)) return null;
  const name = stringOrNull(value.fullName);
  return name ? { name, email: stringOrNull(value.email) } : null;
}

function stringOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

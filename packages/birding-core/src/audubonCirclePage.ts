/**
 * Reads one circle's details (count date, visible compiler, center) from the CBC circles worker,
 * which reads the circle's Audubon page live. The worker sends only leaders Audubon shows publicly.
 */
import { isLatitude, isLongitude } from './coordinates.ts';
import { AudubonRequestError, AudubonUnreachableError } from './errors.ts';
import { CIRCLES_WORKER_URL } from './audubonCircleList.ts';
import { FETCH_TIMEOUT_MS, isRecord, isRequestFailure } from './http.ts';

export interface AudubonCircleDetails {
  readonly code: string;
  readonly name: string;
  readonly stateProvince: string | null;
  readonly lat: number;
  readonly lng: number;
  readonly countDate: string | null;
  readonly compilerName: string | null;
  readonly compilerEmail: string | null;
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
  const leader = Array.isArray(value.leaders) ? value.leaders.find(isRecord) : undefined;
  return {
    code,
    name: stringOrNull(value.name) ?? code,
    stateProvince: stringOrNull(value.stateProvinceId),
    lat: latitude,
    lng: longitude,
    countDate: stringOrNull(value.countDate),
    compilerName: stringOrNull(leader?.fullName),
    compilerEmail: stringOrNull(leader?.email),
    pageUrl: audubonCirclePageUrl(code),
  };
}

function stringOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

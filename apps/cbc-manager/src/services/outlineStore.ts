/**
 * Stores area outlines on the CBC data server under short codes, so an area link can carry the code in place of the
 * outline. The server keeps only the outline, never a note, leader, or other field of the link.
 */
import { CBC_DATA_URL } from '@birdspotter/birding-core/audubonCircleList.ts';
import { FETCH_TIMEOUT_MS, isRecord, isRequestFailure } from '@birdspotter/birding-core/http.ts';
import { isOutlineCode } from './areaLink.ts';

/** The server refuses a larger outline. */
export const OUTLINE_BODY_MAX_BYTES = 16_000;

const OUTLINES_URL = `${CBC_DATA_URL}/outlines`;
const RETRY_AFTER_SECONDS = /^\d+$/;
const TOO_MANY_REQUESTS_STATUS = 429;
const NOT_FOUND_STATUS = 404;
const MAX_RATE_LIMIT_WAIT_SECONDS = 60;

export class OutlineTooLargeError extends Error {
  readonly bytes: number;

  constructor(bytes: number) {
    super(`outlineStore: the outline is over ${OUTLINE_BODY_MAX_BYTES} bytes`);
    this.name = 'OutlineTooLargeError';
    this.bytes = bytes;
  }
}

export class OutlineStoreRateLimitedError extends Error {
  constructor() {
    super('outlineStore: too many outlines stored in a minute');
    this.name = 'OutlineStoreRateLimitedError';
  }
}

export class OutlineStoreRequestError extends Error {
  readonly status: number;

  constructor(status: number) {
    super('outlineStore: the server did not store the outline');
    this.name = 'OutlineStoreRequestError';
    this.status = status;
  }
}

export class OutlineStoreReplyError extends Error {
  constructor() {
    super('outlineStore: the server answered with no outline code');
    this.name = 'OutlineStoreReplyError';
  }
}

export class OutlineNotFoundError extends Error {
  readonly code: string;

  constructor(code: string) {
    super('outlineStore: no outline is stored under the code');
    this.name = 'OutlineNotFoundError';
    this.code = code;
  }
}

export class OutlineFetchError extends Error {
  readonly code: string;
  /** Null when no answer came: no signal, a timeout, or a failed body. */
  readonly status: number | null;

  constructor(code: string, status: number | null, options?: ErrorOptions) {
    super('outlineStore: the outline could not be read', options);
    this.name = 'OutlineFetchError';
    this.code = code;
    this.status = status;
  }
}

export class OutlineStoreUnreachableError extends Error {
  constructor(options?: ErrorOptions) {
    super('outlineStore: the server could not be reached', options);
    this.name = 'OutlineStoreUnreachableError';
  }
}

function retryAfterMs(header: string | null): number {
  const value = header?.trim() ?? '';
  const seconds = RETRY_AFTER_SECONDS.test(value) ? Number(value) : MAX_RATE_LIMIT_WAIT_SECONDS;
  return Math.min(seconds, MAX_RATE_LIMIT_WAIT_SECONDS) * 1000;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function postOutline(body: string): Promise<Response> {
  try {
    return await fetch(OUTLINES_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
  } catch (err) {
    if (isRequestFailure(err)) throw new OutlineStoreUnreachableError({ cause: err });
    throw err;
  }
}

async function readCode(res: Response): Promise<string> {
  try {
    const reply: unknown = await res.json();
    if (isRecord(reply) && isOutlineCode(reply.code)) return reply.code;
  } catch (err) {
    if (!isRequestFailure(err)) throw err;
  }
  throw new OutlineStoreReplyError();
}

/**
 * Waits once when the server asks, for at most a minute, then tries again.
 * @param body the outline as `outlineBody` writes it
 * @returns the code the server stores the outline under; the same outline always gets the same code
 * @throws OutlineTooLargeError when the outline is over `OUTLINE_BODY_MAX_BYTES`
 * @throws OutlineStoreRateLimitedError when the server still asks to wait after one wait
 * @throws OutlineStoreRequestError when the server answers with any other failure
 * @throws OutlineStoreReplyError when the answer holds no code
 * @throws OutlineStoreUnreachableError when the request fails or times out
 */
export async function storeOutline(body: string): Promise<string> {
  const bytes = new TextEncoder().encode(body).length;
  if (bytes > OUTLINE_BODY_MAX_BYTES) throw new OutlineTooLargeError(bytes);
  let res = await postOutline(body);
  if (res.status === TOO_MANY_REQUESTS_STATUS) {
    await wait(retryAfterMs(res.headers.get('Retry-After')));
    res = await postOutline(body);
  }
  if (res.status === TOO_MANY_REQUESTS_STATUS) throw new OutlineStoreRateLimitedError();
  if (!res.ok) throw new OutlineStoreRequestError(res.status);
  return readCode(res);
}

/**
 * @returns the stored outline, as `outlineBody` wrote it
 * @throws OutlineNotFoundError when no outline is stored under the code, or the code is malformed
 * @throws OutlineFetchError when the request fails, times out, or the server answers with another failure
 */
export async function fetchOutline(code: string): Promise<string> {
  if (!isOutlineCode(code)) throw new OutlineNotFoundError(code);
  try {
    const res = await fetch(`${OUTLINES_URL}/${code}`, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (res.status === NOT_FOUND_STATUS) throw new OutlineNotFoundError(code);
    if (!res.ok) throw new OutlineFetchError(code, res.status);
    return await res.text();
  } catch (err) {
    if (isRequestFailure(err)) throw new OutlineFetchError(code, null, { cause: err });
    throw err;
  }
}

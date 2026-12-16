import {
  decodeAnyAreaLink,
  encodeAreaLink,
  InvalidAreaLinkError,
  UnsupportedAreaLinkVersionError,
  withStoredOutline,
  type AreaLinkData,
  type ShortAreaLinkData,
} from '@birdspotter/cbc-manager/services/areaLink.ts';
import { fetchOutline, OutlineFetchError, OutlineNotFoundError } from '@birdspotter/cbc-manager/services/outlineStore.ts';
import { describeError } from '@birdspotter/birding-core/describeError.ts';

export type AreaLinkRead =
  | { readonly status: 'read'; readonly payload: string; readonly data: AreaLinkData }
  | { readonly status: 'failed'; readonly message: string };

/** A short link also has its outline still to fetch. */
export type AreaLinkTextRead = AreaLinkRead | { readonly status: 'short'; readonly link: ShortAreaLinkData };

export const DAMAGED_LINK_MESSAGE =
  'This link or code is damaged or is not a CBC Scout area. Ask the compiler for a new one.';
export const NEWER_LINK_MESSAGE =
  'This area was made by a newer CBC Scout. Close and reopen CBC Scout to update it, then try again.';

export const OUTLINE_NOT_FOUND_MESSAGE =
  "CBC Scout could not find this area's outline. If the link is new, try again in a minute. If it still fails, ask the compiler for a new one.";
export const OUTLINE_UNREACHABLE_MESSAGE =
  'CBC Scout needs a signal once to load this area. Try the link again with a signal.';
export const OUTLINE_FAILED_MESSAGE = "CBC Scout could not load this area's outline. Try the link again later.";
export const LOADING_OUTLINE_NOTICE = "Loading the area's outline…";

const URLS_IN_TEXT = /https?:\/\/\S+/g;
const BARE_PAYLOAD = /^[A-Za-z0-9_-]+$/;
// A link ending a sentence or wrapped in <>, (), or quotes carries that punctuation; base64url never contains it.
const LEADING_PAYLOAD = /^[A-Za-z0-9_-]+/;

function linkPayload(link: string): string | null {
  if (!URL.canParse(link)) return null;
  return LEADING_PAYLOAD.exec(new URL(link).hash.slice(1))?.[0] ?? null;
}

/** @returns the text after `#` in the first link in `text` that has some, the text itself when it is a bare payload, or null */
export function payloadFromText(text: string): string | null {
  const trimmed = text.trim();
  const links = [...trimmed.matchAll(URLS_IN_TEXT)].map((match) => match[0]);
  if (links.length === 0) return BARE_PAYLOAD.test(trimmed) ? trimmed : null;
  for (const link of links) {
    const payload = linkPayload(link);
    if (payload !== null) return payload;
  }
  return null;
}

function describeReadError(err: unknown): string {
  if (err instanceof InvalidAreaLinkError) return DAMAGED_LINK_MESSAGE;
  if (err instanceof UnsupportedAreaLinkVersionError) return NEWER_LINK_MESSAGE;
  return describeError(err);
}

/** Reads an area from a pasted link, a scanned code, or a bare payload, without fetching a short link's outline. */
export function readAreaLinkText(text: string): AreaLinkTextRead {
  const payload = payloadFromText(text);
  if (payload === null) return { status: 'failed', message: DAMAGED_LINK_MESSAGE };
  try {
    const decoded = decodeAnyAreaLink(payload);
    return decoded.kind === 'full' ? { status: 'read', payload, data: decoded.data } : { status: 'short', link: decoded.link };
  } catch (err) {
    return { status: 'failed', message: describeReadError(err) };
  }
}

function describeFetchError(err: unknown): string {
  if (err instanceof OutlineNotFoundError) return OUTLINE_NOT_FOUND_MESSAGE;
  if (err instanceof InvalidAreaLinkError) return DAMAGED_LINK_MESSAGE;
  if (err instanceof OutlineFetchError && err.status === null) return OUTLINE_UNREACHABLE_MESSAGE;
  if (err instanceof OutlineFetchError) return `${OUTLINE_FAILED_MESSAGE} (HTTP ${err.status})`;
  return describeError(err);
}

/**
 * Fetches a short link's outline. The payload returned carries the outline, so the saved area opens with no signal.
 * @returns the area read, or why it could not be
 */
export async function fetchShortAreaLink(link: ShortAreaLinkData): Promise<AreaLinkRead> {
  try {
    const data = withStoredOutline(link.fields, await fetchOutline(link.outlineCode));
    return { status: 'read', payload: encodeAreaLink(data), data };
  } catch (err) {
    return { status: 'failed', message: describeFetchError(err) };
  }
}

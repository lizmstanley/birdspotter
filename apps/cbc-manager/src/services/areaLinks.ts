import { areaDisplayName } from '../components/map/mapText.ts';
import type { AreaBoundaryRow, AreaOption, AssignmentRow, SavedCircle } from '../db/types.ts';
import {
  AREA_NOTE_MAX_LENGTH,
  AreaLinkTooLargeError,
  AreaNoteTooLongError,
  buildAreaLink,
  buildShortAreaLink,
  outlineBody,
  type AreaLink,
  type AreaLinkData,
} from './areaLink.ts';
import { buildAreaLinkData } from './areaShare.ts';
import { describeError } from './describeError.ts';
import {
  OutlineStoreRateLimitedError,
  OutlineStoreRequestError,
  OutlineStoreUnreachableError,
  OutlineTooLargeError,
  storeOutline,
} from './outlineStore.ts';
import { CBC_SCOUT_URL } from './shareApp.ts';

export type AreaLinkResult =
  | {
      status: 'ok';
      link: AreaLink;
      /** Set when the outline could not be stored, so the link carries the whole outline: why it could not. */
      fullLengthReason?: string;
    }
  | { status: 'error'; message: string };

/** Stores an outline body and returns its code, as `storeOutline` does. */
export type OutlineStore = (body: string) => Promise<string>;

export interface AreaLinkEntry {
  readonly areaCode: string;
  readonly areaName: string;
  readonly result: AreaLinkResult;
}

export const NO_OUTLINE_MESSAGE = "No saved outline a link can carry. Import the area's outline on the Map tab.";

// Bounds the codes kept for this page; a circle has a few dozen areas, each edit of an outline adds one.
const MAX_KEPT_CODES = 500;
const storedCodes = new Map<string, Promise<string>>();

/**
 * Making links again, after a phone choice or a reprint, or while another build is still storing, stores no outline
 * twice. A failed store is forgotten so the next build tries again.
 */
function storeOutlineOnce(body: string): Promise<string> {
  const kept = storedCodes.get(body);
  if (kept !== undefined) return kept;
  const code = storeOutline(body);
  if (storedCodes.size >= MAX_KEPT_CODES) storedCodes.delete(storedCodes.keys().next().value ?? '');
  storedCodes.set(body, code);
  code.catch(() => {
    if (storedCodes.get(body) === code) storedCodes.delete(body);
  });
  return code;
}

function describeStoreFailure(err: unknown): string {
  if (err instanceof OutlineStoreUnreachableError) return 'there is no connection';
  if (err instanceof OutlineStoreRateLimitedError) return 'too many links were made in a minute; make them again in a minute';
  if (err instanceof OutlineTooLargeError) return 'the outline is too large to store';
  if (err instanceof OutlineStoreRequestError) return `the outline could not be stored (HTTP ${err.status})`;
  return describeError(err);
}

/**
 * Stores the outline so the link carries only its code. When storing fails, the link carries the whole outline.
 * @returns the area's CBC Scout link, or a message for the compiler saying why it could not be made
 */
export async function makeAreaLink(linkData: AreaLinkData, store: OutlineStore = storeOutlineOnce): Promise<AreaLinkResult> {
  const full = makeFullAreaLink(linkData);
  if (full.status === 'error') return full;
  try {
    const code = await store(outlineBody(full.link.outline));
    return { status: 'ok', link: buildShortAreaLink(CBC_SCOUT_URL, full.link, linkData, code) };
  } catch (err) {
    return { ...full, fullLengthReason: describeStoreFailure(err) };
  }
}

function makeFullAreaLink(linkData: AreaLinkData): AreaLinkResult {
  try {
    return { status: 'ok', link: buildAreaLink(CBC_SCOUT_URL, linkData) };
  } catch (err) {
    if (err instanceof AreaLinkTooLargeError) {
      return { status: 'error', message: 'This outline is too detailed to fit in a link, even simplified.' };
    }
    if (err instanceof AreaNoteTooLongError) {
      return {
        status: 'error',
        message: `The note for counters is ${err.length} characters. Shorten it to ${AREA_NOTE_MAX_LENGTH} or fewer to share the area.`,
      };
    }
    return { status: 'error', message: `Could not make the link: ${describeError(err)}` };
  }
}

export function withoutPhones(linkData: AreaLinkData): AreaLinkData {
  const leaders = linkData.leaders.map(({ name, email }) => (email ? { name, email } : { name }));
  return { ...linkData, leaders };
}

export function hasLeaderPhone(assignments: readonly AssignmentRow[]): boolean {
  return assignments.some((row) => row.is_area_leader && row.area && row.phone?.trim());
}

async function areaEntry(
  circle: SavedCircle,
  boundaries: readonly AreaBoundaryRow[],
  assignments: readonly AssignmentRow[],
  area: Pick<AreaOption, 'code' | 'counter_note'>,
  isPhoneLeftOut: boolean,
  store: OutlineStore
): Promise<AreaLinkEntry> {
  const linkData = buildAreaLinkData(circle, boundaries, assignments, area.code, area.counter_note);
  if (!linkData) {
    return { areaCode: area.code, areaName: areaDisplayName(area.code), result: { status: 'error', message: NO_OUTLINE_MESSAGE } };
  }
  return {
    areaCode: area.code,
    areaName: linkData.areaLabel ?? areaDisplayName(area.code),
    result: await makeAreaLink(isPhoneLeftOut ? withoutPhones(linkData) : linkData, store),
  };
}

/**
 * After a failure that is not about one outline, the rest fail the same way at once, so a lost connection does not
 * wait out every area in turn.
 */
function stoppingAtFirstFailure(store: OutlineStore): OutlineStore {
  let failure: { readonly err: unknown } | null = null;
  return async (body) => {
    if (failure) throw failure.err;
    try {
      return await store(body);
    } catch (err) {
      if (!(err instanceof OutlineTooLargeError)) failure = { err };
      throw err;
    }
  };
}

/**
 * Stores outlines one at a time, so the server's per-minute limit is met by waiting, not by failing.
 * @param onProgress called with the count of areas done after each one
 * @returns one entry per area, in the given order, each the link that area's Share Area makes with the same phone choice
 */
export async function buildEveryAreaLink(
  circle: SavedCircle,
  boundaries: readonly AreaBoundaryRow[],
  assignments: readonly AssignmentRow[],
  areas: readonly Pick<AreaOption, 'code' | 'counter_note'>[],
  isPhoneLeftOut: boolean,
  onProgress: (doneCount: number) => void = () => {},
  store: OutlineStore = storeOutlineOnce
): Promise<AreaLinkEntry[]> {
  const storeUntilFailure = stoppingAtFirstFailure(store);
  const entries: AreaLinkEntry[] = [];
  for (const area of areas) {
    entries.push(await areaEntry(circle, boundaries, assignments, area, isPhoneLeftOut, storeUntilFailure));
    onProgress(entries.length);
  }
  return entries;
}

/** @returns a line saying how many links carry the whole outline and why, or null when every link is short */
export function fullLengthNote(entries: readonly AreaLinkEntry[]): string | null {
  const reasons = entries.flatMap(({ result }) =>
    result.status === 'ok' && result.fullLengthReason ? [result.fullLengthReason] : []
  );
  if (reasons.length === 0) return null;
  const count = reasons.length === 1 ? 'One link is' : `${reasons.length} links are`;
  const why = [...new Set(reasons)].join('; ');
  return `${count} full length, because the outline could not be saved for a short link: ${why}. Full-length links still work.`;
}

/** @returns one row per area whose link was made, keyed by the CSV column headings */
export function areaLinkCsvRows(entries: readonly AreaLinkEntry[]): Record<string, string>[] {
  return entries.flatMap(({ areaCode, areaName, result }) =>
    result.status === 'ok' ? [{ 'Area Code': areaCode, 'Area Name': areaName, Link: result.link.url }] : []
  );
}

/** @returns one `name: link` line per area whose link was made, for pasting into an email */
export function areaLinksPlainText(entries: readonly AreaLinkEntry[]): string {
  return entries
    .flatMap(({ areaName, result }) => (result.status === 'ok' ? [`${areaName}: ${result.link.url}`] : []))
    .join('\n');
}

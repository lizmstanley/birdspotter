import { areaDisplayName } from '../components/map/mapText.ts';
import type { AreaBoundaryRow, AreaOption, AssignmentRow, SavedCircle } from '../db/types.ts';
import {
  AREA_NOTE_MAX_LENGTH,
  AreaLinkTooLargeError,
  AreaNoteTooLongError,
  buildAreaLink,
  type AreaLink,
  type AreaLinkData,
} from './areaLink.ts';
import { buildAreaLinkData } from './areaShare.ts';
import { describeError } from './describeError.ts';
import { CBC_SCOUT_URL } from './shareApp.ts';

export type AreaLinkResult = { status: 'ok'; link: AreaLink } | { status: 'error'; message: string };

export interface AreaLinkEntry {
  readonly areaCode: string;
  readonly areaName: string;
  readonly result: AreaLinkResult;
}

export const NO_OUTLINE_MESSAGE = "No saved outline a link can carry. Import the area's outline on the Map tab.";

/** @returns the area's CBC Scout link, or a message for the compiler saying why it could not be made */
export function makeAreaLink(linkData: AreaLinkData): AreaLinkResult {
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

function areaEntry(
  circle: SavedCircle,
  boundaries: readonly AreaBoundaryRow[],
  assignments: readonly AssignmentRow[],
  area: Pick<AreaOption, 'code' | 'counter_note'>,
  isPhoneLeftOut: boolean
): AreaLinkEntry {
  const linkData = buildAreaLinkData(circle, boundaries, assignments, area.code, area.counter_note);
  if (!linkData) {
    return { areaCode: area.code, areaName: areaDisplayName(area.code), result: { status: 'error', message: NO_OUTLINE_MESSAGE } };
  }
  return {
    areaCode: area.code,
    areaName: linkData.areaLabel ?? areaDisplayName(area.code),
    result: makeAreaLink(isPhoneLeftOut ? withoutPhones(linkData) : linkData),
  };
}

/** @returns one entry per area, in the given order, each the link that area's Share Area makes with the same phone choice */
export function buildEveryAreaLink(
  circle: SavedCircle,
  boundaries: readonly AreaBoundaryRow[],
  assignments: readonly AssignmentRow[],
  areas: readonly Pick<AreaOption, 'code' | 'counter_note'>[],
  isPhoneLeftOut: boolean
): AreaLinkEntry[] {
  return areas.map((area) => areaEntry(circle, boundaries, assignments, area, isPhoneLeftOut));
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

import type { KeyValueStorage } from '@birdspotter/birding-core/storage.ts';
import type { ShortAreaLinkData } from '@birdspotter/cbc-manager/services/areaLink.ts';
import { LOADING_OUTLINE_NOTICE, readAreaLinkText } from './areaLinkText.ts';
import { NO_SAVED_AREAS, readSavedAreas, withArea, writeSavedAreas, type SavedAreas } from './savedAreas.ts';

export interface AreaStartup {
  readonly saved: SavedAreas;
  /** False when the browser blocked reading the stored areas, so `saved` may lack areas the phone keeps. */
  readonly isSavedListRead: boolean;
  /** False when `saved` holds a change the browser did not store. */
  readonly isSaved: boolean;
  readonly error: string | null;
  readonly notice: string | null;
  /** The opening link when it is short: its outline is fetched once the app is up. */
  readonly pendingLink: ShortAreaLinkData | null;
}

export const STORAGE_BLOCKED_MESSAGE =
  'Your browser blocked saving areas. Loaded areas work until you close CBC Scout.';
export const BROWSER_TAB_NOTICE =
  'Area loaded in this browser tab. CBC Scout on the Home Screen keeps its own areas. If you add it now, this area should come along. If the area is not there, load it in that app with Paste link or Scan QR code.';

export function unreadableAreasMessage(count: number): string {
  return count === 1
    ? 'A saved area could not be read and was removed. Load it again from its link.'
    : `${count} saved areas could not be read and were removed. Load them again from their links.`;
}

/**
 * @param hasStorageApart true when the installed app does not see what this page saves
 * @returns the browser-tab notice when the loaded area may not be in the installed app, else null
 */
export function noticeForAddressLoad(hasStorageApart: boolean): string | null {
  return hasStorageApart ? BROWSER_TAB_NOTICE : null;
}

/** @returns the page address when it carries area data, after removing that data from the address bar */
export function takeAreaLinkFromAddress(win: Window): string | null {
  const { location, history } = win;
  if (location.hash.length < 2) return null;
  const href = location.href;
  history.replaceState(history.state, '', `${location.pathname}${location.search}`);
  return href;
}

function startNotice(readStatus: string | undefined, hasStorageApart: boolean): string | null {
  if (readStatus === 'short') return LOADING_OUTLINE_NOTICE;
  return readStatus === 'read' ? noticeForAddressLoad(hasStorageApart) : null;
}

interface StoredStart {
  readonly saved: SavedAreas;
  readonly isStorageBlocked: boolean;
  readonly unreadableCount: number;
  readonly legacyCircleCount: number;
}

function readStoredAreas(storage: KeyValueStorage | null): StoredStart {
  if (!storage) return { saved: NO_SAVED_AREAS, isStorageBlocked: true, unreadableCount: 0, legacyCircleCount: 0 };
  try {
    return { ...readSavedAreas(storage), isStorageBlocked: false };
  } catch {
    return { saved: NO_SAVED_AREAS, isStorageBlocked: true, unreadableCount: 0, legacyCircleCount: 0 };
  }
}

/**
 * Reads the saved areas, adds the area a browser tab handed over and then the one from the opening link, so the link's
 * is the active one, and saves the result. A handed-over payload that cannot be read adds nothing and says nothing.
 * A short opening link is handed back as `pendingLink`, since its outline needs a fetch.
 * @param startLink the page address when it carried area data, else null
 * @param hasStorageApart true when the installed app does not see what this page saves
 * @param handoffPayload the area payload a browser tab left for this installed app, else null
 */
export function startSavedAreas(
  storage: KeyValueStorage | null,
  startLink: string | null,
  hasStorageApart: boolean,
  handoffPayload: string | null = null
): AreaStartup {
  const stored = readStoredAreas(storage);
  const handoff = handoffPayload === null ? null : readAreaLinkText(handoffPayload);
  const read = startLink === null ? null : readAreaLinkText(startLink);
  const saved = [handoff, read].reduce(
    (areas, next) => (next?.status === 'read' ? withArea(areas, next.payload, next.data) : areas),
    stored.saved
  );
  const isChanged = saved !== stored.saved || stored.unreadableCount > 0 || stored.legacyCircleCount > 0;
  const isBlocked = isChanged && (storage === null || stored.isStorageBlocked || !writeSavedAreas(storage, saved));

  const errors = [
    ...(stored.unreadableCount > 0 ? [unreadableAreasMessage(stored.unreadableCount)] : []),
    ...(read?.status === 'failed' ? [read.message] : []),
    ...(isBlocked ? [STORAGE_BLOCKED_MESSAGE] : []),
  ];
  return {
    saved,
    isSavedListRead: !stored.isStorageBlocked,
    isSaved: !isBlocked,
    error: errors.length > 0 ? errors.join(' ') : null,
    notice: startNotice(read?.status, hasStorageApart),
    pendingLink: read?.status === 'short' ? read.link : null,
  };
}

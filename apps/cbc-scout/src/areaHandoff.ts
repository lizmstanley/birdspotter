import { hasStorageApartFromInstalledApp, isInstalledAppleApp } from '@birdspotter/birding-core/installOffer.ts';
import type { KeyValueStorage } from '@birdspotter/birding-core/storage.ts';
import { readSavedAreas, type SavedEntry } from './savedAreas.ts';

export const AREA_HANDOFF_COOKIE = 'cbc_scout_area_handoff';

const MAX_AGE_SECONDS = 7 * 24 * 60 * 60;
// Browsers drop a cookie whose name and value together pass this.
const COOKIE_MAX_BYTES = 4096;

function setCookie(win: Window, path: string, value: string, maxAgeSeconds: number): void {
  try {
    win.document.cookie = `${AREA_HANDOFF_COOKIE}=${value}; Max-Age=${maxAgeSeconds}; Path=${path}; Secure; SameSite=Lax`;
  } catch (err) {
    // With cookies blocked the installed app starts with no area, and its counter loads the link there.
    console.warn('CBC Scout: the area cookie could not be written', err);
  }
}

/**
 * In an iPhone or iPad browser tab, leaves the active area where iOS copies it into the app at Add to Home Screen:
 * cookies are all it copies. With no active area, a found circle, or a link too large for a cookie, it clears the one
 * an earlier area left. Elsewhere it does nothing.
 * @param path the app's own folder, so no other app on the site is sent the cookie
 */
export function writeAreaHandoff(win: Window, path: string, active: SavedEntry | null): void {
  if (!hasStorageApartFromInstalledApp(win)) return;
  // A payload is base64url, one byte per character, so it needs no encoding.
  if (active?.kind === 'area' && AREA_HANDOFF_COOKIE.length + active.payload.length <= COOKIE_MAX_BYTES) {
    setCookie(win, path, active.payload, MAX_AGE_SECONDS);
  } else {
    setCookie(win, path, '', 0);
  }
}

function isStillSaved(storage: KeyValueStorage | null, payload: string): boolean {
  if (!storage) return true;
  try {
    return readSavedAreas(storage).saved.areas.some((entry) => entry.kind === 'area' && entry.payload === payload);
  } catch {
    // Blocked storage is shared with no other tab, so nothing can have removed or replaced the area.
    return true;
  }
}

/**
 * Writes the active area's cookie again when the counter comes back to a tab. The tab may be out of date: with no area
 * of its own, or one another tab has removed or loaded a newer link for, it leaves the cookie as that tab set it.
 */
export function renewAreaHandoff(
  win: Window,
  path: string,
  storage: KeyValueStorage | null,
  active: SavedEntry | null
): void {
  if (active?.kind === 'area' && isStillSaved(storage, active.payload)) writeAreaHandoff(win, path, active);
}

/** @returns in the installed app on iPhone or iPad, the area payload a browser tab left, not yet checked; else null */
export function readAreaHandoff(win: Window): string | null {
  if (!isInstalledAppleApp(win)) return null;
  try {
    const prefix = `${AREA_HANDOFF_COOKIE}=`;
    const pair = win.document.cookie.split('; ').find((entry) => entry.startsWith(prefix));
    return pair?.slice(prefix.length) || null;
  } catch {
    return null;
  }
}

/**
 * Deletes the installed app's copy once its areas are saved. Left in place, it would bring back an area the counter
 * removed. While they are not saved it stays for the next start.
 */
export function settleAreaHandoff(win: Window, path: string, isSaved: boolean): void {
  if (isSaved && isInstalledAppleApp(win)) setCookie(win, path, '', 0);
}

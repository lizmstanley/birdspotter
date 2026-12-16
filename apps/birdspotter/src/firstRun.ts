import type { KeyValueStorage } from '@birdspotter/birding-core/storage.ts';
import { FIRST_RUN_DONE_STORAGE_KEY } from './appIdentity.ts';

const DONE = 'done';

/** @returns true once the person has left the first screen, on this device */
export function isFirstRunDone(storage: KeyValueStorage | null): boolean {
  try {
    return storage?.getItem(FIRST_RUN_DONE_STORAGE_KEY) === DONE;
  } catch {
    // Storage the browser blocks shows the first screen again on each open, which still leads into the app.
    return false;
  }
}

/** Records that the person left the first screen. A blocked write only brings the screen back on the next open. */
export function markFirstRunDone(storage: KeyValueStorage | null): void {
  try {
    storage?.setItem(FIRST_RUN_DONE_STORAGE_KEY, DONE);
  } catch {
    // See isFirstRunDone.
  }
}

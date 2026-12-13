import { useEffect } from 'react';
import type { KeyValueStorage } from '@birdspotter/birding-core/storage.ts';
import { renewAreaHandoff, writeAreaHandoff } from './areaHandoff.ts';
import type { SavedEntry } from './savedAreas.ts';

/** In an iPhone or iPad browser tab, keeps the active area in the cookie the installed app starts from. */
export function useAreaHandoff(storage: KeyValueStorage | null, activeArea: SavedEntry | null): void {
  useEffect(() => {
    writeAreaHandoff(window, import.meta.env.BASE_URL, activeArea);
    // iOS keeps a tab open for days with no reload, so coming back to it also counts as a visit.
    function renew(): void {
      if (document.visibilityState !== 'visible') return;
      renewAreaHandoff(window, import.meta.env.BASE_URL, storage, activeArea);
    }
    document.addEventListener('visibilitychange', renew);
    return () => document.removeEventListener('visibilitychange', renew);
  }, [storage, activeArea]);
}

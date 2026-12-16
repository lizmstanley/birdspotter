import type { KeyValueStorage } from '@birdspotter/birding-core/storage.ts';
import { useEffect, useRef, useState } from 'react';
import { useLatest } from '@birdspotter/birding-core/useLatest.ts';
import { fetchShortAreaLink, LOADING_OUTLINE_NOTICE, readAreaLinkText, type AreaLinkRead } from './areaLinkText.ts';
import type { ShortAreaLinkData } from '@birdspotter/cbc-manager/services/areaLink.ts';
import { browserCaches, deleteSavedMap } from './offlineMap.ts';
import { noticeForAddressLoad, STORAGE_BLOCKED_MESSAGE, takeAreaLinkFromAddress, type AreaStartup } from './areaStartup.ts';
import { settleAreaHandoff } from './areaHandoff.ts';
import { ShortLinkLoads } from './shortLinkLoads.ts';
import { useAreaHandoff } from './useAreaHandoff.ts';
import { hasStorageApartFromInstalledApp } from '@birdspotter/birding-core/installOffer.ts';
import {
  activeSavedArea,
  withActiveArea,
  withArea,
  withAreaKeepingChoice,
  withCircle,
  withoutArea,
  writeSavedAreas,
  type FoundCircle,
  type SavedAreas,
} from './savedAreas.ts';

export type AreaLinkSource = 'address' | 'paste' | 'scan';

interface SavedAreasOptions {
  readonly startup: AreaStartup;
  readonly storage: KeyValueStorage | null;
  readonly setError: (message: string | null) => void;
  readonly setNotice: (message: string | null) => void;
  /** Runs after a load from any source, or a found circle, makes its entry the active one. */
  readonly onLoad: () => void;
}

export function useSavedAreas({ startup, storage, setError, setNotice, onLoad }: SavedAreasOptions) {
  const [saved, setSaved] = useState(startup.saved);
  const savedRef = useLatest(saved);
  const pendingLinkRef = useRef(startup.pendingLink);
  const [shortLinkLoads] = useState(() => new ShortLinkLoads());

  function keep(next: SavedAreas): void {
    setSaved(next);
    const isSaved = storage !== null && writeSavedAreas(storage, next);
    if (!isSaved) setError(STORAGE_BLOCKED_MESSAGE);
    settleAreaHandoff(window, import.meta.env.BASE_URL, isSaved);
  }

  /** @returns true when the link held an area and it is now the active one */
  async function loadShortLink(link: ShortAreaLinkData, source: AreaLinkSource): Promise<boolean> {
    const load = shortLinkLoads.start();
    setNotice(LOADING_OUTLINE_NOTICE);
    const read = await fetchShortAreaLink(link);
    const { isLatestChoice, isLastPending } = shortLinkLoads.finish(load);
    if (isLastPending) setNotice(null);
    if (isLatestChoice) return keepRead(read, source);
    if (read.status === 'failed') {
      setError(read.message);
      return false;
    }
    // Another area became active while this one loaded: it is saved, and that choice stands.
    keep(withAreaKeepingChoice(savedRef.current, read.payload, read.data));
    return false;
  }

  /** @returns true when the read held an area and it is now the active one */
  function keepRead(read: AreaLinkRead, source: AreaLinkSource): boolean {
    if (read.status === 'failed') {
      setError(read.message);
      return false;
    }
    setError(null);
    setNotice(source === 'address' ? noticeForAddressLoad(hasStorageApartFromInstalledApp(window)) : null);
    // A short link's fetch may have outlasted other changes, so the latest areas are the ones added to.
    keep(withArea(savedRef.current, read.payload, read.data));
    shortLinkLoads.recordChoice();
    onLoad();
    return true;
  }

  /** @returns true when the text held an area and it is now the active one */
  async function loadAreaText(text: string, source: AreaLinkSource): Promise<boolean> {
    const read = readAreaLinkText(text);
    return read.status === 'short' ? loadShortLink(read.link, source) : keepRead(read, source);
  }

  const loadShortLinkRef = useLatest(loadShortLink);
  useEffect(() => {
    // A ref, not state, so StrictMode's second run of this effect finds it taken and fetches nothing.
    const link = pendingLinkRef.current;
    if (link === null) return;
    pendingLinkRef.current = null;
    void loadShortLinkRef.current(link, 'address');
  }, [loadShortLinkRef]);

  const loadAreaTextRef = useLatest(loadAreaText);
  useEffect(() => {
    function handleHashChange(): void {
      const link = takeAreaLinkFromAddress(window);
      if (link !== null) void loadAreaTextRef.current(link, 'address');
    }
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [loadAreaTextRef]);

  const activeArea = activeSavedArea(saved);
  useAreaHandoff(storage, activeArea);

  return {
    areas: saved.areas,
    activeArea,
    loadAreaText,
    pickArea: (key: string) => {
      shortLinkLoads.recordChoice();
      keep(withActiveArea(saved, key));
    },
    saveCircle: (circle: FoundCircle) => {
      shortLinkLoads.recordChoice();
      setError(null);
      setNotice(null);
      keep(withCircle(saved, circle));
      onLoad();
    },
    removeArea: (key: string) => {
      const isArea = saved.areas.some((entry) => entry.key === key && entry.kind === 'area');
      keep(withoutArea(saved, key));
      const caches = browserCaches();
      // A map left by a blocked Cache API has no area to show it in, so the counter is not told.
      if (isArea && caches) void deleteSavedMap(caches, key);
    },
  };
}

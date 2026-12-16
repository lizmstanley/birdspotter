import type { KeyValueStorage } from '@birdspotter/birding-core/storage.ts';
import { useEffect, useRef, useState } from 'react';
import { useLatest } from '@birdspotter/birding-core/useLatest.ts';
import { fetchShortAreaLink, LOADING_OUTLINE_NOTICE, readAreaLinkText, type AreaLinkRead } from './areaLinkText.ts';
import type { ShortAreaLinkData } from '@birdspotter/cbc-manager/services/areaLink.ts';
import { browserCaches, deleteSavedMap } from './offlineMap.ts';
import { noticeForAddressLoad, STORAGE_BLOCKED_MESSAGE, takeAreaLinkFromAddress, type AreaStartup } from './areaStartup.ts';
import { settleAreaHandoff } from './areaHandoff.ts';
import { useAreaHandoff } from './useAreaHandoff.ts';
import { hasStorageApartFromInstalledApp } from '@birdspotter/birding-core/installOffer.ts';
import {
  activeSavedArea,
  withActiveArea,
  withArea,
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
  // Counts the counter's choices, so a short link fetched after a later choice does not take the active area from it.
  const choiceCountRef = useRef(0);
  const shortLoadCountRef = useRef(0);

  function keep(next: SavedAreas): void {
    setSaved(next);
    const isSaved = storage !== null && writeSavedAreas(storage, next);
    if (!isSaved) setError(STORAGE_BLOCKED_MESSAGE);
    settleAreaHandoff(window, import.meta.env.BASE_URL, isSaved);
  }

  /** @returns true when the link held an area and it is now the active one */
  async function loadShortLink(link: ShortAreaLinkData, source: AreaLinkSource): Promise<boolean> {
    const choiceCount = ++choiceCountRef.current;
    shortLoadCountRef.current += 1;
    setNotice(LOADING_OUTLINE_NOTICE);
    const read = await fetchShortAreaLink(link);
    shortLoadCountRef.current -= 1;
    if (choiceCount === choiceCountRef.current) return keepRead(read, source);
    // The counter chose another area while this one loaded: it is saved, and the choice stands.
    if (shortLoadCountRef.current === 0) setNotice(null);
    if (read.status === 'read') {
      const latest = savedRef.current;
      const next = withArea(latest, read.payload, read.data);
      // The area takes the place of a found circle with the same code, so a choice of that circle passes to the area.
      const isChoiceKept = next.areas.some((entry) => entry.key === latest.activeKey);
      keep(isChoiceKept ? { ...next, activeKey: latest.activeKey } : next);
    }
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
    onLoad();
    return true;
  }

  /** @returns true when the text held an area and it is now the active one */
  async function loadAreaText(text: string, source: AreaLinkSource): Promise<boolean> {
    const read = readAreaLinkText(text);
    if (read.status !== 'short') {
      choiceCountRef.current += 1;
      return keepRead(read, source);
    }
    return loadShortLink(read.link, source);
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
      choiceCountRef.current += 1;
      keep(withActiveArea(saved, key));
    },
    saveCircle: (circle: FoundCircle) => {
      choiceCountRef.current += 1;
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

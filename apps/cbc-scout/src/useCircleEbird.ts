import { useEffect, useMemo, useState } from 'react';
import type { NearbyData } from '@birdspotter/birding-core/useNearbyData.ts';
import {
  circleEbirdNearbyData,
  CircleEbirdError,
  fetchCircleEbird,
  readAgainAt,
  type CircleEbird,
} from './circleEbird.ts';

type ListsRead =
  | {
      readonly status: 'loaded';
      readonly lists: CircleEbird;
      readonly againAt: number;
      readonly isNoSignalCopy: boolean;
    }
  | { readonly status: 'none'; readonly againAt: number }
  | { readonly status: 'failed' };

interface Read {
  readonly circleCode: string;
  readonly lists: ListsRead;
}

/**
 * Reads a circle's eBird lists from the CBC data server with no refresh timer. It reads again once the saved lists
 * are 6 hours old or the local day ends, so they are never shown past either. With no signal, lists saved on the hold
 * date stay until the day ends. A failed read, or one that fell back to saved lists, tries again when the phone comes
 * back online or the app comes back into view, since a weak signal never fires `online`.
 * @param circleCode the active area's circle, or null to read nothing
 * @param holdDate see `fetchCircleEbird`
 * @returns the lists while they load and once they have; null with no circle code, no lists, or a failed read
 */
export function useCircleEbird(circleCode: string | null, holdDate: string | null): NearbyData | null {
  const [read, setRead] = useState<Read | null>(null);
  const [attempt, setAttempt] = useState(0);
  const current = read?.circleCode === circleCode ? read.lists : null;
  const isFailed = current?.status === 'failed';
  const needsSignal = isFailed || (current?.status === 'loaded' && current.isNoSignalCopy);
  const againAt = current && current.status !== 'failed' ? current.againAt : null;

  useEffect(() => {
    if (!needsSignal) return;
    const retry = (): void => setAttempt((count) => count + 1);
    const retryWhenShown = (): void => {
      if (document.visibilityState === 'visible') retry();
    };
    window.addEventListener('online', retry);
    document.addEventListener('visibilitychange', retryWhenShown);
    return () => {
      window.removeEventListener('online', retry);
      document.removeEventListener('visibilitychange', retryWhenShown);
    };
  }, [needsSignal]);

  // A phone can pause timers while the page is hidden, so the visibility check covers a timer that never fired.
  useEffect(() => {
    if (againAt === null) return;
    const readAgainIfDue = (): void => {
      if (document.visibilityState === 'visible' && Date.now() >= againAt) setAttempt((count) => count + 1);
    };
    const timer = setTimeout(readAgainIfDue, Math.max(0, againAt - Date.now()));
    document.addEventListener('visibilitychange', readAgainIfDue);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', readAgainIfDue);
    };
  }, [againAt]);

  useEffect(() => {
    if (circleCode === null) return;
    let isCurrent = true;
    fetchCircleEbird(circleCode, holdDate).then(
      (saved) => {
        if (!isCurrent) return;
        const againAt = readAgainAt(saved, Date.now(), holdDate);
        const lists: ListsRead = saved
          ? {
              status: 'loaded',
              lists: saved.lists,
              againAt,
              isNoSignalCopy: saved.isNoSignalCopy,
            }
          : { status: 'none', againAt };
        setRead({ circleCode, lists });
      },
      (err: unknown) => {
        if (!isCurrent) return;
        if (err instanceof CircleEbirdError) {
          setRead({ circleCode, lists: { status: 'failed' } });
        } else {
          // Rethrown inside a state update so the error boundary sees it.
          setRead(() => {
            throw err;
          });
        }
      }
    );
    return () => {
      isCurrent = false;
    };
  }, [circleCode, holdDate, attempt]);

  return useMemo(() => {
    if (circleCode === null) return null;
    if (current === null) return circleEbirdNearbyData(null);
    return current.status === 'loaded' ? circleEbirdNearbyData(current.lists, current.isNoSignalCopy) : null;
  }, [circleCode, current]);
}

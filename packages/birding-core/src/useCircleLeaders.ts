import { useEffect, useState } from 'react';
import { fetchAudubonCircleDetails, type CircleLeader } from './audubonCirclePage.ts';
import { AudubonRequestError, AudubonUnreachableError } from './errors.ts';

export type CircleLeaders =
  | { readonly status: 'loading' }
  | { readonly status: 'loaded'; readonly leaders: readonly CircleLeader[] }
  | { readonly status: 'failed' };

interface Read {
  readonly code: string;
  readonly leaders: CircleLeaders;
}

const LOADING: CircleLeaders = { status: 'loading' };

/**
 * Reads a circle's visible leaders from the CBC data server each time the code changes. A failed read tries again
 * when the phone comes back online or the app comes back into view, since a weak signal never fires `online`. They live only in this component state, never in storage.
 * @returns null when there is no circle
 */
export function useCircleLeaders(code: string | null): CircleLeaders | null {
  const [read, setRead] = useState<Read | null>(null);
  const [attempt, setAttempt] = useState(0);
  const isFailed = read !== null && read.code === code && read.leaders.status === 'failed';

  useEffect(() => {
    if (!isFailed) return;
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
  }, [isFailed]);

  useEffect(() => {
    if (code === null) return;
    let isCurrent = true;
    fetchAudubonCircleDetails(code).then(
      (details) => {
        if (isCurrent) setRead({ code, leaders: { status: 'loaded', leaders: details?.leaders ?? [] } });
      },
      (err: unknown) => {
        if (!isCurrent) return;
        if (err instanceof AudubonRequestError || err instanceof AudubonUnreachableError) {
          setRead({ code, leaders: { status: 'failed' } });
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
  }, [code, attempt]);
  if (code === null) return null;
  return read?.code === code ? read.leaders : LOADING;
}

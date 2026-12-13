import { useEffect, useState } from 'react';
import { loadMicrohabitats, type MicrohabitatSet } from './microhabitats.ts';

/**
 * Reads the habitat spots once each time it is switched on: the saved copy at once, then the file from the network.
 * @param isOn false reads and fetches nothing
 * @returns the latest spots that passed the checks, or null while off or with none yet
 */
export function useMicrohabitats(isOn: boolean): MicrohabitatSet | null {
  const [set, setSet] = useState<MicrohabitatSet | null>(null);

  useEffect(() => {
    if (!isOn) return;
    const stop = new AbortController();
    const read = async (): Promise<void> => {
      for await (const next of loadMicrohabitats(stop.signal)) {
        if (stop.signal.aborted) return;
        setSet(next);
      }
    };
    read().catch((err: unknown) => {
      if (stop.signal.aborted) return;
      // Rethrown inside a state update so the error boundary sees it.
      setSet(() => {
        throw err;
      });
    });
    // Hiding the spots, or leaving the circle, stops a request in flight, as Help and the privacy page say.
    return () => stop.abort();
  }, [isOn]);

  return isOn ? set : null;
}

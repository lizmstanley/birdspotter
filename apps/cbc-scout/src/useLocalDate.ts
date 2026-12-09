import { useEffect, useState } from 'react';
import { localDate } from '@birdspotter/birding-core/ebirdCache.ts';
import { nextLocalMidnight } from '@birdspotter/birding-core/nearbyRefresh.ts';

/** @returns today's local date, as YYYY-MM-DD, updated at local midnight */
export function useLocalDate(): string {
  // A new object each check, so a timer that fires before midnight still schedules the next one.
  const [day, setDay] = useState(() => ({ date: localDate(new Date()) }));
  useEffect(() => {
    const now = Date.now();
    const timer = setTimeout(() => setDay({ date: localDate(new Date()) }), nextLocalMidnight(now) - now);
    return () => clearTimeout(timer);
  }, [day]);
  return day.date;
}

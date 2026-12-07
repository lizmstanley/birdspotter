import { fillEffortForm, type EffortValues } from '@birdspotter/cbc-manager/services/effortShare.ts';
import type { CountSession } from './countSession.ts';
import { resultsEmailFor, type ResultsEmail } from './resultsEmail.ts';
import { countAreaData, type SavedEntry } from './savedAreas.ts';
import type { SessionTotals } from './sessionStretches.ts';
import { formatAmount, type StoppedSession } from './sessionSummary.ts';
import { dateFieldValue } from './typedEffort.ts';

/** How Share effort sends this count's effort. `sheet` opens the phone's share sheet, for a link that names no destination. */
export type CountEffortShare =
  | { readonly kind: 'email'; readonly email: ResultsEmail }
  | { readonly kind: 'sheet' }
  | { readonly kind: 'form'; readonly url: string }
  | { readonly kind: 'none' };

/**
 * Read at share time from the saved copy of the area the count started in, so a newer link loaded before sharing
 * wins. A count with no area, or a link with neither a choice nor a results email, shares through the share sheet.
 */
export function effortShareFor(
  session: Pick<CountSession, 'circleCode' | 'areaCode'>,
  entries: readonly SavedEntry[]
): CountEffortShare {
  const share = countAreaData(session, entries)?.effortShare;
  if (share?.kind === 'form' || share?.kind === 'none') return share;
  const email = resultsEmailFor(session, entries);
  return email ? { kind: 'email', email } : { kind: 'sheet' };
}

/** `HH:MM` on a 24-hour clock, in local time, as form time questions take it. */
function clockTime(time: number): string {
  const date = new Date(time);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function effortValues(session: StoppedSession, totals: SessionTotals): EffortValues {
  return {
    area: session.areaCode ?? '',
    date: dateFieldValue(session.startTime),
    start: clockTime(session.startTime),
    end: clockTime(session.stopTime),
    hours: formatAmount(totals.totalHours),
    miles: formatAmount(totals.carMiles + totals.footMiles),
    participants: String(session.participants),
    foot_hours: formatAmount(totals.footHours),
    foot_miles: formatAmount(totals.footMiles),
    car_hours: formatAmount(totals.carHours),
    car_miles: formatAmount(totals.carMiles),
  };
}

/** @returns the form address with this count's effort in place of its placeholders; distances always in miles */
export function effortFormUrl(url: string, session: StoppedSession, totals: SessionTotals): string {
  return fillEffortForm(url, effortValues(session, totals));
}

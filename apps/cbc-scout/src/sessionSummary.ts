import { DISTANCE_UNIT_NAMES, fromMiles, type DistanceUnit } from '@birdspotter/birding-core/distanceUnit.ts';
import type { CountSession, TravelMode } from './countSession.ts';
import type { SessionTotals } from './sessionStretches.ts';

export type StoppedSession = CountSession & { readonly stopTime: number };

/** The count sheet's words for each mode. */
export const MODE_LABELS: Readonly<Record<TravelMode, string>> = { foot: 'By foot', car: 'By vehicle' };

export function formatDate(time: number): string {
  return new Date(time).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatTime(time: number): string {
  return new Date(time).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

export function formatAmount(value: number): string {
  return value.toFixed(2);
}

/** The count sheet's word for the unit, at the start of a line or a column. */
export const DISTANCE_LABELS: Readonly<Record<DistanceUnit, string>> = { mi: 'Miles', km: 'Km' };

export function formatDistanceAmount(miles: number, unit: DistanceUnit): string {
  return formatAmount(fromMiles(miles, unit));
}

/** A phone records one party. */
const PARTIES_PER_COUNT = 1;

/** The counter replaces this with the area number before sending; the circle manager reads it like any area. */
export const AREA_TO_FILL_IN = '[fill in before sharing]';

function areaLine(session: Pick<CountSession, 'areaCode' | 'circleCode'>): string | null {
  const area = session.areaCode ?? (session.circleCode ? AREA_TO_FILL_IN : null);
  return area === null ? null : `Area #: ${area}`;
}

/**
 * The circle manager reads these lines back (`pastedParty.ts`), so a change to a label or format changes both.
 * @param unit the unit the distance lines show and name
 * @returns the effort as plain text, with the count sheet's fields in its order
 */
export function sessionSummaryText(session: StoppedSession, totals: SessionTotals, unit: DistanceUnit): string {
  const label = DISTANCE_LABELS[unit];
  const area = areaLine(session);
  return [
    'Christmas Bird Count party effort',
    ...(area ? [area] : []),
    ...(session.areaName ? [session.areaName] : []),
    `${formatDate(session.startTime)}, ${formatTime(session.startTime)} to ${formatTime(session.stopTime)}`,
    `Participants: ${session.participants}`,
    `Parties: ${PARTIES_PER_COUNT}`,
    `Hours by vehicle: ${formatAmount(totals.carHours)}`,
    `Hours by foot: ${formatAmount(totals.footHours)}`,
    `${label} by vehicle: ${formatDistanceAmount(totals.carMiles, unit)}`,
    `${label} by foot: ${formatDistanceAmount(totals.footMiles, unit)}`,
    ...(totals.gapMiles > 0 ? [gapNote(totals.gapMiles, unit)] : []),
  ].join('\n');
}

export function gapNote(gapMiles: number, unit: DistanceUnit): string {
  const amount = formatDistanceAmount(gapMiles, unit);
  return `${amount} of these ${DISTANCE_UNIT_NAMES[unit]} are straight lines across gaps in the route.`;
}

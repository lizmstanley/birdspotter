import { DISTANCE_UNIT_NAMES, fromMiles, type DistanceUnit } from '@birdspotter/birding-core/distanceUnit.ts';
import type { CountSession, TravelMode } from './countSession.ts';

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

export function gapNote(gapMiles: number, unit: DistanceUnit): string {
  const amount = formatDistanceAmount(gapMiles, unit);
  return `${amount} of these ${DISTANCE_UNIT_NAMES[unit]} are straight lines across gaps in the route.`;
}

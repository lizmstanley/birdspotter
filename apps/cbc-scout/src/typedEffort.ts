import { toMiles, type DistanceUnit } from '@birdspotter/birding-core/distanceUnit.ts';
import { isParticipantCount, type TypedEffort } from './countSession.ts';

/** What the counter typed, as the form's fields hold it. */
export interface TypedEffortFields {
  /** `YYYY-MM-DD`, as a date input gives it */
  readonly date: string;
  /** `HH:MM`, as a time input gives it */
  readonly startTime: string;
  readonly stopTime: string;
  readonly participants: string;
  readonly carHours: string;
  readonly footHours: string;
  /** In the distance unit from Settings */
  readonly carDistance: string;
  readonly footDistance: string;
}

export type TypedEffortRead =
  | { readonly status: 'read'; readonly effort: TypedEffort }
  | { readonly status: 'invalid'; readonly problem: string };

/** The circle manager's paste refuses more (`partyForm.ts`). */
const MAX_AMOUNT = 99999.99;
const MAX_PARTICIPANTS = 2_147_483_647;
/** The shared text rounds to two decimals, so more would not read back as typed. */
const AMOUNT_PATTERN = /^(\d+(\.\d{0,2})?|\.\d{1,2})$/;

/** @returns a blank form for a count on `date` */
export function blankEffortFields(date: string): TypedEffortFields {
  return {
    date,
    startTime: '',
    stopTime: '',
    participants: '1',
    carHours: '',
    footHours: '',
    carDistance: '',
    footDistance: '',
  };
}

/** @returns `time` as a date input's `YYYY-MM-DD`, in local time */
export function dateFieldValue(time: number): string {
  const date = new Date(time);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** @returns milliseconds since the epoch in local time, or null unless the date and time are on the calendar and clock */
function localTime(date: string, time: string): number | null {
  const dateParts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const timeParts = /^(\d{2}):(\d{2})$/.exec(time);
  if (!dateParts || !timeParts) return null;
  const [year, month, day, hour, minute] = [...dateParts.slice(1), ...timeParts.slice(1)].map(Number);
  const at = new Date(year, month - 1, day, hour, minute);
  const isOnCalendar = at.getMonth() === month - 1 && at.getDate() === day;
  return isOnCalendar && at.getHours() === hour && at.getMinutes() === minute ? at.getTime() : null;
}

/**
 * @param text may use a decimal comma, the only separator a decimal keypad offers in many regions
 * @returns the amount, 0 for blank, or null unless a number from 0 to the maximum with at most two decimals
 */
function amountValue(text: string): number | null {
  const trimmed = text.trim().replace(',', '.');
  if (trimmed === '') return 0;
  if (!AMOUNT_PATTERN.test(trimmed)) return null;
  const value = Number(trimmed);
  return value <= MAX_AMOUNT ? value : null;
}

function participantsValue(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return isParticipantCount(value) && value <= MAX_PARTICIPANTS ? value : null;
}

function invalid(problem: string): TypedEffortRead {
  return { status: 'invalid', problem };
}

/** @returns the effort to save, or the first thing the counter must fix */
export function readTypedEffort(fields: TypedEffortFields, unit: DistanceUnit): TypedEffortRead {
  const startTime = localTime(fields.date, fields.startTime);
  const stopTime = localTime(fields.date, fields.stopTime);
  if (startTime === null || stopTime === null) return invalid('Enter the date and the start and stop times.');
  if (stopTime < startTime) return invalid('The stop time is before the start time.');

  const participants = participantsValue(fields.participants);
  if (participants === null) return invalid('Participants must be a whole number, 1 or more.');

  const carHours = amountValue(fields.carHours);
  const footHours = amountValue(fields.footHours);
  const carDistance = amountValue(fields.carDistance);
  const footDistance = amountValue(fields.footDistance);
  if (carHours === null || footHours === null || carDistance === null || footDistance === null) {
    return invalid('Hours and distances must be numbers from 0 to 99999.99, with at most two decimals.');
  }

  const totals = { carHours, footHours, carMiles: toMiles(carDistance, unit), footMiles: toMiles(footDistance, unit) };
  return { status: 'read', effort: { startTime, stopTime, participants, totals } };
}

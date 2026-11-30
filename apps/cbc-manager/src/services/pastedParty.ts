import { toMiles } from '@birdspotter/birding-core/distanceUnit.ts';
import type { Party } from '../db/types.ts';
import { amountValue, participantsValue } from './partyForm.ts';
import { seasonOfCountDay } from './season.ts';

/** One party's effort, as the effort message from CBC Scout states it. Distances are in miles. */
export interface PastedParty {
  /** The message's `Area #`, or null when it names none */
  readonly area: string | null;
  /** The line under `Area #` naming the circle and area, or null when there is none */
  readonly areaName: string | null;
  readonly startTime: number;
  readonly stopTime: number;
  readonly participants: number;
  readonly carHours: number;
  readonly footHours: number;
  readonly feederHours: number;
  readonly carMiles: number;
  readonly footMiles: number;
}

export type PastedPartyRead =
  | {
      readonly status: 'read';
      readonly party: PastedParty;
      /** The circle's own spelling of the message's area, or null when the compiler must pick one */
      readonly areaCode: string | null;
      /** The season the count's date falls in when the circle has it, or null when the compiler must pick one */
      readonly season: number | null;
    }
  | { readonly status: 'failed'; readonly message: string };

const LABELS = [
  'Area #',
  'Participants',
  'Parties',
  'Hours by vehicle',
  'Hours by foot',
  'Hours feeder watching',
  'Miles by vehicle',
  'Miles by foot',
  'Km by vehicle',
  'Km by foot',
] as const;
type Label = (typeof LABELS)[number];

const WHEN_LABEL = 'date and time';
const WHEN_EXAMPLE = 'Sat, Dec 19, 2026, 7:00 AM to 4:30 PM';
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** CBC Scout writes this with `toLocaleDateString` and `toLocaleTimeString` in `en-US`, weekday first. */
const WHEN_LINE =
  /^(?:[a-z]{3},\s*)?([a-z]{3})\s+(\d{1,2}),\s*(\d{4}),\s*(\d{1,2}):(\d{2})\s*([ap]m)\s+to\s+(\d{1,2}):(\d{2})\s*([ap]m)$/i;
/** A message from CBC Scout carries one party. */
const PARTIES_PER_MESSAGE = 1;
const CENTS = 100;

class PastedLineProblem extends Error {
  readonly problem: string;

  constructor(problem: string) {
    super(`pastedParty: ${problem}`);
    this.name = 'PastedLineProblem';
    this.problem = problem;
  }
}

/** @returns the text's lines without the `>` a quoted reply adds, trimmed, and without the blank lines some mail apps add */
function plainLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/^[\s>]*/, '').trim())
    .filter((line) => line !== '');
}

function labelOf(line: string): Label | undefined {
  const name = line.split(':', 1)[0].trim().toLowerCase();
  return LABELS.find((label) => label.toLowerCase() === name);
}

/** The message's values, each kept once, so a quoted reply repeating a line reads as one. */
interface MessageLines {
  readonly values: ReadonlyMap<Label, ReadonlySet<string>>;
  readonly when: ReadonlySet<string>;
  readonly areaName: string | null;
}

function messageLines(text: string): MessageLines {
  const lines = plainLines(text);
  const values = new Map<Label, Set<string>>();
  const when = new Set<string>();
  let areaName: string | null = null;
  lines.forEach((line, index) => {
    if (WHEN_LINE.test(line)) {
      when.add(line);
      return;
    }
    const label = labelOf(line);
    if (!label) return;
    const value = line.slice(line.indexOf(':') + 1).trim();
    values.set(label, (values.get(label) ?? new Set()).add(value));
    const next = lines.at(index + 1) ?? '';
    if (label === 'Area #' && next !== '' && !WHEN_LINE.test(next) && !labelOf(next)) areaName ??= next;
  });
  return { values, when, areaName };
}

function severalLines(label: string): PastedLineProblem {
  return new PastedLineProblem(`The message has more than one "${label}" line. Paste one message at a time.`);
}

function missingLine(label: string): PastedLineProblem {
  return new PastedLineProblem(`The message has no "${label}" line. Paste the whole message from CBC Scout.`);
}

/** @returns the line's value, or undefined when the message has no such line */
function optionalValue(lines: MessageLines, label: Label): string | undefined {
  const values = [...(lines.values.get(label) ?? [])];
  if (values.length > 1) throw severalLines(label);
  return values.at(0);
}

function filled(label: Label, value: string | undefined): string {
  if (value === undefined || value === '') throw missingLine(label);
  return value;
}

function requiredValue(lines: MessageLines, label: Label): string {
  return filled(label, optionalValue(lines, label));
}

function amountOf(label: Label, text: string): number {
  const value = amountValue(text);
  if (value === null) throw new PastedLineProblem(`"${label}" must be a number from 0 to 99999.99.`);
  return value;
}

function clockHours(hour: number, meridiem: string): number {
  return (hour % 12) + (meridiem.toLowerCase() === 'pm' ? 12 : 0);
}

function readWhen(lines: MessageLines): { readonly startTime: number; readonly stopTime: number } {
  const found = [...lines.when];
  if (found.length > 1) throw severalLines(WHEN_LABEL);
  if (found.length === 0) {
    throw new PastedLineProblem(`The message has no ${WHEN_LABEL} line, such as "${WHEN_EXAMPLE}".`);
  }
  const unreadable = new PastedLineProblem(
    `The ${WHEN_LABEL} line does not read as a date and times, such as "${WHEN_EXAMPLE}".`
  );
  const match = WHEN_LINE.exec(found[0]);
  if (!match) throw unreadable;
  const [, month, day, year, startHour, startMinute, startMeridiem, stopHour, stopMinute, stopMeridiem] = match;
  const monthIndex = MONTHS.indexOf(month.toLowerCase());
  const date = new Date(Number(year), monthIndex, Number(day));
  const times = [Number(startHour), Number(startMinute), Number(stopHour), Number(stopMinute)];
  const isClock = times[0] >= 1 && times[0] <= 12 && times[2] >= 1 && times[2] <= 12 && times[1] < 60 && times[3] < 60;
  if (monthIndex < 0 || date.getDate() !== Number(day) || !isClock) throw unreadable;
  const at = (hour: number, minute: number) => new Date(date).setHours(hour, minute);
  const startTime = at(clockHours(times[0], startMeridiem), times[1]);
  const stopTime = at(clockHours(times[2], stopMeridiem), times[3]);
  if (stopTime < startTime) {
    throw new PastedLineProblem(`The ${WHEN_LABEL} line has the stop time before the start time.`);
  }
  return { startTime, stopTime };
}

function readMiles(lines: MessageLines, mode: 'vehicle' | 'foot'): number {
  const milesLabel = `Miles by ${mode}` as const;
  const kmLabel = `Km by ${mode}` as const;
  const miles = optionalValue(lines, milesLabel);
  const km = optionalValue(lines, kmLabel);
  if (miles !== undefined && km !== undefined) throw severalLines(`Miles or Km by ${mode}`);
  if (km === undefined) return amountOf(milesLabel, filled(milesLabel, miles));
  return Math.round(toMiles(amountOf(kmLabel, filled(kmLabel, km)), 'km') * CENTS) / CENTS;
}

function readParticipants(lines: MessageLines): number {
  const participants = participantsValue(requiredValue(lines, 'Participants'));
  if (participants === null) throw new PastedLineProblem('"Participants" must be a whole number, 1 or more.');
  return participants;
}

function checkParties(lines: MessageLines): void {
  const parties = optionalValue(lines, 'Parties');
  if (parties !== undefined && Number(parties) !== PARTIES_PER_MESSAGE) {
    throw new PastedLineProblem('"Parties" must be 1. Add each party from its own message.');
  }
}

/** @throws PastedLineProblem naming the line that is missing, repeated, or unreadable */
function readParty(text: string): PastedParty {
  const lines = messageLines(text);
  checkParties(lines);
  const area = optionalValue(lines, 'Area #');
  const feederHours = optionalValue(lines, 'Hours feeder watching');
  return {
    area: area || null,
    areaName: lines.areaName,
    ...readWhen(lines),
    participants: readParticipants(lines),
    carHours: amountOf('Hours by vehicle', requiredValue(lines, 'Hours by vehicle')),
    footHours: amountOf('Hours by foot', requiredValue(lines, 'Hours by foot')),
    feederHours: feederHours === undefined ? 0 : amountOf('Hours feeder watching', feederHours),
    carMiles: readMiles(lines, 'vehicle'),
    footMiles: readMiles(lines, 'foot'),
  };
}

function sameCode(a: string, b: string): boolean {
  return a.trim().toUpperCase() === b.trim().toUpperCase();
}

/**
 * Reads one party from the text lines of a pasted CBC Scout effort message. A party code line, which older
 * CBC Scout versions added, is ignored.
 * @param areaCodes the open circle's area codes
 * @param seasons the seasons the open circle has
 */
export function readPastedParty(text: string, areaCodes: readonly string[], seasons: readonly number[]): PastedPartyRead {
  let party: PastedParty;
  try {
    party = readParty(text);
  } catch (err) {
    if (err instanceof PastedLineProblem) return { status: 'failed', message: err.problem };
    throw err;
  }
  const { area } = party;
  const areaCode = area === null ? null : (areaCodes.find((code) => sameCode(code, area)) ?? null);
  const datedSeason = seasonOfCountDay(party.startTime);
  const season = datedSeason !== null && seasons.includes(datedSeason) ? datedSeason : null;
  return { status: 'read', party, areaCode, season };
}

/** @returns the party row for `party`, filed under `areaCode` */
export function partyFromPaste(party: PastedParty, partyId: string, areaCode: string): Party {
  return {
    party_id: partyId,
    area_code: areaCode,
    start_time: party.startTime,
    stop_time: party.stopTime,
    participants: party.participants,
    car_hours: party.carHours,
    foot_hours: party.footHours,
    feeder_hours: party.feederHours,
    car_miles: party.carMiles,
    foot_miles: party.footMiles,
  };
}

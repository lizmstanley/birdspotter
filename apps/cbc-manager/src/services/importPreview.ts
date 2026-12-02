import type { Availability, ImportedParticipantRow, TravelPreference } from '../db/pgliteDb';

export interface ColumnMapping {
  nameCol: string;
  emailCol: string;
  areaCol: string;
  rsvpCol: string;
  typeCol: string;
  noteCol: string;
  availabilityCol: string;
  fromCol: string;
  toCol: string;
  travelCol: string;
}

/** @returns true when every header in the file feeds a field and an email column is chosen. */
export function isEveryHeaderMapped(headers: string[], mapping: ColumnMapping): boolean {
  const mapped = new Set(Object.values(mapping));
  return mapping.emailCol !== '' && headers.every((h) => mapped.has(h));
}

/** Per column: the text found in the file -> the app value the user chose for it. */
export type ValueMap = Record<string, string>;

export interface ValueMaps {
  readonly rsvp: ValueMap;
  readonly type: ValueMap;
  readonly availability: ValueMap;
  readonly travel: ValueMap;
}

export const NO_VALUE_CHOICES: ValueMaps = { rsvp: {}, type: {}, availability: {}, travel: {} };

export const RSVP_OPTIONS: { value: string; label: string }[] = [
  { value: 'no_response', label: 'No response' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'undecided', label: 'Undecided' },
  { value: 'declined_keep', label: 'Declined, keep on list' },
  { value: 'declined_remove', label: 'Declined, remove from list' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'no_show', label: 'No show' },
];

export const COUNTER_OPTIONS: { value: string; label: string }[] = [
  { value: 'field', label: 'Field' },
  { value: 'home_feeders', label: 'Home feeders' },
  { value: 'both', label: 'Field and feeders' },
  { value: 'coordinator_only', label: 'Coordinator only' },
];

/** The empty value leaves what is stored. */
export const AVAILABILITY_OPTIONS: { value: Availability | ''; label: string }[] = [
  { value: '', label: 'Not given' },
  { value: 'full_day', label: 'Full day' },
  { value: 'partial', label: 'Part of the day' },
];

/** The empty value leaves what is stored. */
export const TRAVEL_OPTIONS: { value: TravelPreference | ''; label: string }[] = [
  { value: '', label: 'Not given' },
  { value: 'drive', label: 'Drive' },
  { value: 'walk', label: 'Walk' },
  { value: 'either', label: 'Drive or walk' },
];

function matchOption(options: { value: string; label: string }[], text: string): string | undefined {
  return options.find((o) => o.value === text || o.label.toLowerCase() === text)?.value;
}

/** Reads free text loosely. Text it does not recognize is no response, never a confirmation. */
export function normalizeRsvp(raw?: string): string {
  const t = (raw ?? '').trim().toLowerCase();
  const exact = matchOption(RSVP_OPTIONS, t);
  if (exact) return exact;
  if (!t) return 'confirmed';
  if (/\b(maybe|undecided|pending|tbd)\b/.test(t)) return 'undecided';
  if (t.includes('remove')) return 'declined_remove';
  if (/\bno[- ]?show\b/.test(t)) return 'no_show';
  if (t.includes('cancel')) return 'cancelled';
  if (/^(yes|y)\b/.test(t)) return 'confirmed';
  if (/declin|\b(can|won)['’]?t\b|cannot|\bno\b|^n$/.test(t)) return 'declined_keep';
  if (/\bnot\b/.test(t)) return 'no_response';
  if (/\b(yes|confirmed)\b/.test(t)) return 'confirmed';
  return 'no_response';
}

export function normalizeCounterType(raw?: string): string {
  const t = (raw ?? '').trim().toLowerCase();
  const exact = matchOption(COUNTER_OPTIONS, t);
  if (exact) return exact;
  if (t.includes('both') || (t.includes('field') && t.includes('feeder'))) return 'both';
  if (t.includes('feeder')) return 'home_feeders';
  if (t.includes('coord')) return 'coordinator_only';
  return 'field';
}

/** Reads free text loosely. Text it does not recognize is not given, so the stored value stays. */
export function normalizeAvailability(raw?: string): Availability | '' {
  const t = (raw ?? '').trim().toLowerCase();
  const exact = AVAILABILITY_OPTIONS.find((o) => o.value === t || (t !== '' && o.label.toLowerCase() === t));
  if (exact) return exact.value;
  if (/\b(full|all|whole|entire)\b/.test(t)) return 'full_day';
  if (/\b(part|half|morning|afternoon|evening|owl|until|till|after|before|only)/.test(t)) return 'partial';
  return '';
}

/** Reads free text loosely. Text it does not recognize is not given, so the stored value stays. */
export function normalizeTravel(raw?: string): TravelPreference | '' {
  const t = (raw ?? '').trim().toLowerCase();
  const exact = TRAVEL_OPTIONS.find((o) => o.value === t || (t !== '' && o.label.toLowerCase() === t));
  if (exact) return exact.value;
  const isDrive = /\b(driv|car)/.test(t);
  const isWalk = /\b(walk|foot|hik)/.test(t);
  if (/\b(either|both|any)\b/.test(t) || (isDrive && isWalk)) return 'either';
  if (isDrive) return 'drive';
  if (isWalk) return 'walk';
  return '';
}

const CLOCK_TIME = /^(\d{1,2})(?:[:.](\d{2}))?(?::\d{2})?\s*([ap])?\.?\s*(?:m\.?)?$/;
const DAY_FRACTION = /^0?\.\d+$/;
const MINUTES_PER_DAY = 24 * 60;

function hhmm(hours: number, minutes: number): string {
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

/**
 * Reads a time of day as `HH:MM`: `7`, `7:30`, `07:30:00`, `7:30 pm`, `7am`, `noon`, or a spreadsheet time (a fraction of a day).
 * @returns null when the text is not a time
 */
export function readTimeOfDay(text: string): string | null {
  const t = text.trim().toLowerCase();
  if (t === 'noon') return '12:00';
  if (DAY_FRACTION.test(t)) {
    const minutes = Math.round(Number(t) * MINUTES_PER_DAY);
    return minutes < MINUTES_PER_DAY ? hhmm(Math.floor(minutes / 60), minutes % 60) : null;
  }
  const match = CLOCK_TIME.exec(t);
  if (!match) return null;
  const [, hourText, minuteText = '00', half] = match;
  const hour = Number(hourText);
  const minutes = Number(minuteText);
  if (minutes > 59) return null;
  if (!half) return hour <= 23 ? hhmm(hour, minutes) : null;
  if (hour < 1 || hour > 12) return null;
  return hhmm((hour % 12) + (half === 'p' ? 12 : 0), minutes);
}

type TimeWindowCells = { from?: string; to?: string } | 'unreadable';

/** @returns the row's times as `HH:MM`, or unreadable when a time cell is not a time or the window ends before it starts */
function readTimeWindow(row: Record<string, unknown>, mapping: ColumnMapping): TimeWindowCells {
  const fromText = cell(row, mapping.fromCol);
  const toText = cell(row, mapping.toCol);
  const from = fromText ? readTimeOfDay(fromText) : undefined;
  const to = toText ? readTimeOfDay(toText) : undefined;
  if (from === null || to === null) return 'unreadable';
  // Zero-padded 24-hour times sort as text in time order.
  if (from !== undefined && to !== undefined && to <= from) return 'unreadable';
  return { from, to };
}

/** @returns how many rows have a time the import leaves out: not a time, or a window that ends before it starts */
export function countUnreadableTimes(rawRows: Record<string, unknown>[], mapping: ColumnMapping): number {
  return rawRows.filter((row) => readTimeWindow(row, mapping) === 'unreadable').length;
}

const MAX_DISTINCT = 30;

/** The different values in one column, most common first. Blank cells are included as ''. */
export function distinctValues(
  rows: Record<string, unknown>[],
  column: string
): { value: string; count: number }[] {
  if (!column) return [];
  const counts = new Map<string, number>();
  for (const row of rows) {
    const v = String(row[column] ?? '').trim();
    counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value))
    .slice(0, MAX_DISTINCT);
}

function cell(row: Record<string, unknown>, column: string): string {
  return column ? String(row[column] ?? '').trim() : '';
}

/** @returns the option holding the chosen value, as the option's own type; undefined for none or the empty option */
function optionValue<T extends string>(options: { value: T | '' }[], chosen: string): T | undefined {
  return options.find((o) => o.value !== '' && o.value === chosen)?.value || undefined;
}

/**
 * Rows as the app will read them, after any value choices the user made.
 * A skipped RSVP or type column leaves that field undefined, so the import keeps the value already stored.
 * So do an availability or travel value read as not given, and times the import cannot read.
 */
export function buildRows(
  rawRows: Record<string, unknown>[],
  mapping: ColumnMapping,
  values: ValueMaps
): ImportedParticipantRow[] {
  return rawRows.map((row) => {
    const rsvpRaw = cell(row, mapping.rsvpCol);
    const typeRaw = cell(row, mapping.typeCol);
    const availabilityRaw = cell(row, mapping.availabilityCol);
    const travelRaw = cell(row, mapping.travelCol);
    const availability = optionValue(
      AVAILABILITY_OPTIONS,
      values.availability[availabilityRaw] ?? normalizeAvailability(availabilityRaw)
    );
    const travel = optionValue(TRAVEL_OPTIONS, values.travel[travelRaw] ?? normalizeTravel(travelRaw));
    const window = readTimeWindow(row, mapping);
    return {
      full_name: cell(row, mapping.nameCol),
      email: cell(row, mapping.emailCol),
      area_code: cell(row, mapping.areaCol) || null,
      rsvp_status: mapping.rsvpCol ? (values.rsvp[rsvpRaw] ?? normalizeRsvp(rsvpRaw)) : undefined,
      counter_type: mapping.typeCol ? (values.type[typeRaw] ?? normalizeCounterType(typeRaw)) : undefined,
      note: cell(row, mapping.noteCol),
      availability,
      available_from: window === 'unreadable' ? undefined : window.from,
      available_to: window === 'unreadable' ? undefined : window.to,
      travel_preference: travel,
    };
  });
}

export interface ImportCheck {
  total: number;
  /** Rows the import will skip: no usable email. */
  skippedNoEmail: number;
  /** Emails that appear more than once. Later rows update the same person. */
  duplicateEmails: string[];
  /** Area codes in the file that the circle does not have yet. They are created on import. */
  newAreas: string[];
  willImport: number;
}

export function checkRows(rows: ImportedParticipantRow[], knownAreaCodes: string[]): ImportCheck {
  const known = new Set(knownAreaCodes.map((c) => c.trim().toLowerCase()));
  const seen = new Set<string>();
  const dupes = new Set<string>();
  const newAreas = new Map<string, string>();
  let skipped = 0;
  for (const r of rows) {
    const email = r.email.trim().toLowerCase();
    if (!email.includes('@')) {
      skipped += 1;
      continue;
    }
    if (seen.has(email)) dupes.add(email);
    seen.add(email);
    const area = r.area_code?.trim();
    if (area && !known.has(area.toLowerCase())) newAreas.set(area.toLowerCase(), area);
  }
  return {
    total: rows.length,
    skippedNoEmail: skipped,
    duplicateEmails: [...dupes],
    newAreas: [...newAreas.values()],
    willImport: rows.length - skipped,
  };
}

/** A small example file that imports with no changes. All names and emails are made up. */
export const SAMPLE_HEADERS = ['Name', 'Email', 'Area', 'RSVP', 'Counter Type', 'Notes'];

export const SAMPLE_ROWS: Record<string, string>[] = [
  { Name: 'Alex Example', Email: 'alex@example.com', Area: 'A1', RSVP: 'Yes', 'Counter Type': 'Field', Notes: 'Area leader' },
  { Name: 'Sam Sample', Email: 'sam@example.com', Area: 'B2', RSVP: 'Maybe', 'Counter Type': 'Feeder', Notes: '' },
  { Name: 'Jordan Placeholder', Email: 'jordan@example.com', Area: '', RSVP: 'No', 'Counter Type': 'Field', Notes: 'Prefers mornings' },
];

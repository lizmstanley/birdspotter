import type { AssignmentRow, Availability, TravelPreference } from '../db/pgliteDb.ts';
import { areasByParticipation } from './rosterSummary.ts';

export const TRAVEL_LABELS: Record<TravelPreference, string> = {
  drive: 'Drives',
  walk: 'Walks',
  either: 'Drives or walks',
};

export const TRAVEL_CHOICES = Object.keys(TRAVEL_LABELS) as TravelPreference[];

export const AVAILABILITY_LABELS: Record<Availability, string> = {
  full_day: 'Full day',
  partial: 'Part of the day',
};

/** @returns when the person is free on count day, or null when not known */
export function availabilityText(
  availability: Availability | null,
  from: string | null,
  to: string | null
): string | null {
  if (availability !== 'partial') return availability ? AVAILABILITY_LABELS[availability] : null;
  if (from && to) return `Free ${from} to ${to}`;
  if (from) return `Free from ${from}`;
  if (to) return `Free until ${to}`;
  return AVAILABILITY_LABELS.partial;
}

/** @returns the person's availability, travel, and companions as one line, empty when none is known */
export function seasonDetailsLine(
  row: Pick<AssignmentRow, 'availability' | 'available_from' | 'available_to' | 'travel_preference' | 'linked_companions'>
): string {
  const companions = row.linked_companions.map((c) => c.full_name).join(', ');
  return [
    availabilityText(row.availability, row.available_from, row.available_to),
    row.travel_preference ? TRAVEL_LABELS[row.travel_preference] : null,
    companions ? `With ${companions}` : null,
  ]
    .filter((part): part is string => part !== null)
    .join(' · ');
}

/** One companion's area change: `from_area` is replaced by the person's new area, or null when the area is added. */
export interface CompanionAreaChange {
  readonly participation_id: number;
  readonly full_name: string;
  readonly from_area: string | null;
}

export interface CompanionOffer {
  readonly changes: CompanionAreaChange[];
  /** Companions placed only in other areas, left there */
  readonly staying: Array<{ readonly full_name: string; readonly areas: string[] }>;
}

type OfferRow = Pick<AssignmentRow, 'participation_id' | 'area' | 'full_name' | 'linked_companions'>;

/** The person's companions on this season's list, each with their areas; companions not confirmed or undecided are left out. */
function companionsWithAreas(rows: readonly OfferRow[], participationId: number) {
  const areas = areasByParticipation(rows);
  const listed = new Set(rows.map((row) => row.participation_id));
  const links = rows.find((row) => row.participation_id === participationId)?.linked_companions ?? [];
  return links
    .filter((link) => listed.has(link.participation_id))
    .map((link) => ({ ...link, areas: areas.get(link.participation_id) ?? [] }));
}

/**
 * The same move for the person's companions: one in `fromArea` moves to `toArea`, and one with no area gets it.
 * A companion already in `toArea` is left out; one only in other areas stays there.
 */
export function companionsToReassign(
  rows: readonly OfferRow[],
  participationId: number,
  fromArea: string | null,
  toArea: string
): CompanionOffer {
  const changes: CompanionAreaChange[] = [];
  const staying: CompanionOffer['staying'] = [];
  for (const companion of companionsWithAreas(rows, participationId)) {
    if (companion.areas.includes(toArea)) continue;
    const { participation_id, full_name, areas } = companion;
    if (fromArea && areas.includes(fromArea)) {
      changes.push({ participation_id, full_name, from_area: fromArea });
    } else if (areas.length === 0) {
      changes.push({ participation_id, full_name, from_area: null });
    } else {
      staying.push({ full_name, areas });
    }
  }
  return { changes, staying };
}

/** Adds `toArea` to each of the person's companions who is not in it yet; their other areas stay. */
export function companionsToAdd(rows: readonly OfferRow[], participationId: number, toArea: string): CompanionOffer {
  const changes = companionsWithAreas(rows, participationId)
    .filter((companion) => !companion.areas.includes(toArea))
    .map((companion) => ({ participation_id: companion.participation_id, full_name: companion.full_name, from_area: null }));
  return { changes, staying: [] };
}

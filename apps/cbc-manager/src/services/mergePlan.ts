import type { PersonHistory } from '../db/pgliteDb.ts';
import { seasonDetailsLine } from './seasonDetails.ts';

/** A season both people have a record for. */
export interface SharedSeason {
  readonly count_year: number;
  readonly kept_rsvp: string;
  readonly dropped_rsvp: string;
  /** Counter type, preferred areas, availability, and travel. The record whose RSVP loses loses these too; its areas and companions move. */
  readonly kept_details: string;
  readonly dropped_details: string;
}

/** What merging the dropped person into the kept one will do, for the compiler to check first. */
export interface MergePlan {
  /** Newest first */
  readonly shared_seasons: readonly SharedSeason[];
  /** Seasons only the dropped person has, newest first */
  readonly moved_seasons: readonly number[];
  /** The dropped person's emails, which join the kept person's as alternates */
  readonly moved_emails: readonly string[];
  /** The Google Group email after the merge */
  readonly group_email: string | null;
  readonly first_year_participated: number | null;
  /** Both usernames when both are set and differ in more than case; the compiler picks one */
  readonly ebird_conflict: { readonly kept: string; readonly dropped: string } | null;
  readonly moved_note_count: number;
  readonly moved_status_count: number;
}

function seasonsWithRecord(history: PersonHistory): PersonHistory['seasons'] {
  return history.seasons.filter((s) => s.participation_id !== null);
}

function ownDetails(season: PersonHistory['seasons'][number]): string {
  const preferred = season.preferred_area_codes ?? [];
  return [
    season.counter_type === 'home_feeders' ? 'Feeders' : '',
    preferred.length > 0 ? `Prefers ${preferred.join(', ')}` : '',
    seasonDetailsLine({ ...season, linked_companions: [] }),
  ]
    .filter(Boolean)
    .join(' · ');
}

function earlier(a: number | null, b: number | null): number | null {
  if (a === null) return b;
  if (b === null) return a;
  return Math.min(a, b);
}

export function planMerge(kept: PersonHistory, dropped: PersonHistory): MergePlan {
  const keptSeasons = new Map(seasonsWithRecord(kept).map((s) => [s.count_year, s]));
  const droppedSeasons = seasonsWithRecord(dropped);
  const shared = droppedSeasons.flatMap((s) => {
    const keptSeason = keptSeasons.get(s.count_year);
    if (!keptSeason) return [];
    return [
      {
        count_year: s.count_year,
        kept_rsvp: keptSeason.rsvp_status,
        dropped_rsvp: s.rsvp_status,
        kept_details: ownDetails(keptSeason),
        dropped_details: ownDetails(s),
      },
    ];
  });
  const keptUsername = kept.person.ebird_username;
  const droppedUsername = dropped.person.ebird_username;
  // eBird usernames are stored case-insensitive, so two spellings in different case are one username.
  const isEbirdConflict =
    keptUsername !== null && droppedUsername !== null && keptUsername.toLowerCase() !== droppedUsername.toLowerCase();
  const groupEmail = (history: PersonHistory) => history.emails.find((e) => e.is_group_email)?.email ?? null;
  return {
    shared_seasons: shared,
    moved_seasons: droppedSeasons.filter((s) => !keptSeasons.has(s.count_year)).map((s) => s.count_year),
    moved_emails: dropped.emails.map((e) => e.email),
    group_email: groupEmail(kept) ?? groupEmail(dropped),
    first_year_participated: earlier(kept.person.first_year_participated, dropped.person.first_year_participated),
    ebird_conflict: isEbirdConflict ? { kept: keptUsername, dropped: droppedUsername } : null,
    moved_note_count: dropped.person_notes.length + dropped.seasons.reduce((sum, s) => sum + s.notes.length, 0),
    moved_status_count: dropped.status_history.length,
  };
}

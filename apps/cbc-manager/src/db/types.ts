import type { EffortShareKind } from '../services/effortShare.ts';

export interface SavedCircle {
  code: string;
  name: string;
  state_province: string | null;
  center_lat: number;
  center_lng: number;
  radius_miles: number;
  is_favorite: boolean;
  is_active: boolean;
  /** Where counters send effort. Null means the area link carries none. */
  results_email: string | null;
  /** How CBC Scout counters send their effort. Area links carry it. */
  effort_share: EffortShareKind;
  /** Kept whatever the choice, so switching back to the form keeps it; links carry it only with `form`. */
  effort_form_url: string | null;
  count_date: string | null;
  audubon_url: string | null;
  current_year: number | null;
}

/** One area a person covers this season, or their one row with `area` null when they cover none. */
export interface AssignmentRow {
  circle_code: string;
  participation_id: number;
  person_id: number;
  area: string | null;
  cities: string | null;
  full_name: string;
  email: string | null;
  rsvp_status: string;
  counter_type: string | null;
  is_area_leader: boolean;
  companions: string | null;
  active_notes: string;
  first_year_participated: number | null;
  seasons_counted: number;
  phone: string | null;
  availability: Availability | null;
  /** `HH:MM`, set only for a partial day */
  available_from: string | null;
  /** `HH:MM`, set only for a partial day */
  available_to: string | null;
  /** The season's choice, else the person's usual one */
  travel_preference: TravelPreference | null;
  /** Roster people counting with this person this season, by name */
  linked_companions: CompanionLink[];
}

/** Another person's participation in the same season, linked as counting together. */
export interface CompanionLink {
  readonly participation_id: number;
  readonly person_id: number;
  readonly full_name: string;
}

/** Someone who can be linked as a companion: another person with a record in the same season. */
export interface CompanionChoice {
  readonly participation_id: number;
  readonly full_name: string;
}

export type RosterStatus =
  | 'active'
  | 'inactive'
  | 'removed_requested'
  | 'removed_no_show'
  | 'moved_away'
  | 'deceased'
  | 'external_contact';

export type TravelPreference = 'drive' | 'walk' | 'either';

export type Availability = 'full_day' | 'partial';

/** What the compiler records for one person's season. */
export interface SeasonDetailsInput {
  readonly availability: Availability | null;
  /** `HH:MM`. Only a partial day has a window; either end may be unknown. */
  readonly available_from: string | null;
  readonly available_to: string | null;
  /** Null means the person's usual choice applies. */
  readonly travel_preference: TravelPreference | null;
  /** Replaces the season's companion links. */
  readonly companion_participation_ids: readonly number[];
}

/** The person fields the compiler edits together. Blank text is stored as null, except the name, which is required. */
export interface PersonDetailsInput {
  readonly full_name: string;
  readonly phone: string | null;
  readonly ebird_username: string | null;
  readonly travel_preference: TravelPreference | null;
}

/** Another person in the same circle, offered as the second record of a merge. */
export interface MergeCandidate {
  readonly person_id: number;
  readonly full_name: string;
  /** The primary email */
  readonly email: string | null;
}

/** The person kept by a merge, or the one merged into them and deleted. */
export type MergeSide = 'kept' | 'dropped';

/** What the compiler decides before merging two records of one person. */
export interface MergeChoices {
  /** Seasons both people have where the dropped person's RSVP and season details win. Every other shared season keeps the kept person's. */
  readonly dropped_rsvp_years: readonly number[];
  /** Whose eBird username stays. Each side falls back to the other's when it has none. */
  readonly ebird_username_from: MergeSide;
}

export interface RosterStatusChange {
  readonly status: RosterStatus;
  readonly reason: string;
  /** `YYYY-MM-DD`, or null when the date is not known */
  readonly changed_on: string | null;
}

export type NoteAuthor = 'counter' | 'compiler';

export type NoteCategory = 'general' | 'coordination' | 'warning' | 'future_compiler';

/** A note about one person. With a season it is a season note, without one a person note. */
export interface PersonNote {
  readonly id: number;
  readonly count_year: number | null;
  /** counter: the counter's own words about themself. compiler: the compiler's. */
  readonly author: NoteAuthor;
  readonly category: NoteCategory;
  readonly body: string;
  readonly is_pinned: boolean;
}

/** The note fields the compiler sets. The body is trimmed and required. */
export type PersonNoteInput = Omit<PersonNote, 'id'>;

export interface PersonHistory {
  person: {
    id: number;
    full_name: string;
    roster_status: RosterStatus;
    experience_level: string | null;
    phone: string | null;
    ebird_username: string | null;
    travel_preference: TravelPreference | null;
    first_year_participated: number | null;
    current_year: number | null;
    /** The circle's seasons, newest first */
    circle_seasons: number[];
  };
  emails: Array<{
    id: number;
    email: string;
    is_primary: boolean;
    is_group_email: boolean;
    /** True when the compiler chose the Google Group email; a list import never moves it */
    is_group_email_chosen: boolean;
    on_current_list: boolean;
    in_audubon_list: boolean;
  }>;
  /** Newest change first */
  status_history: Array<{ id: number; status: RosterStatus; changed_on: string | null; reason: string | null }>;
  seasons: Array<{
    count_year: number;
    /** Null when the season has only notes for this person */
    participation_id: number | null;
    rsvp_status: string;
    /** The season's areas in area order, empty when the person had none. */
    areas: Array<{ area_code: string; is_area_leader: boolean }>;
    counter_type: string | null;
    preferred_area_codes: string[] | null;
    availability: Availability | null;
    /** `HH:MM` */
    available_from: string | null;
    /** `HH:MM` */
    available_to: string | null;
    /** The season's own choice; null when the person's usual one applies */
    travel_preference: TravelPreference | null;
    linked_companions: CompanionLink[];
    /** Pinned first, then oldest first */
    notes: PersonNote[];
  }>;
  /** Notes with no season, pinned first, then oldest first */
  person_notes: PersonNote[];
}

export interface OpenAreaRow {
  circle_code: string;
  area: string;
  cities: string | null;
  notable_spots: string | null;
  walking_friendly: boolean | null;
  active_restrictions: string | null;
  confirmed_field_counters: number;
  feeder_only_counters: number;
}

export interface ReminderRow {
  circle_code: string;
  person_id: number;
  full_name: string;
  email: string | null;
  last_year_counted: number | null;
}

export interface PossibleOutreachRow {
  circle_code: string;
  person_id: number;
  full_name: string;
  roster_status: string;
  /** not_on_list: on the Audubon list, not the current list. old_email: on the current list, with another email too. */
  reason: 'not_on_list' | 'old_email';
  email: string | null;
  /** Emails that are not on the current list, for reason old_email. */
  old_emails: string | null;
  last_year_counted: number | null;
  warnings: string;
}

export interface AreaOption {
  code: string;
  cities: string | null;
  notable_spots?: string | null;
  active_restrictions: string | null;
  counter_note: string | null;
  is_counted: boolean;
  results_received: boolean;
}

export interface AreaBoundaryRow {
  circle_code: string;
  code: string;
  label: string | null;
  boundary_geojson: {
    type: 'Polygon' | 'MultiPolygon' | 'LineString' | 'Point';
    coordinates: unknown;
  };
}

export interface ImportedParticipantRow {
  full_name: string;
  email: string;
  area_code?: string | null;
  /** Undefined when the file has no RSVP for this row. */
  rsvp_status?: string;
  /** Undefined when the file has no counter type for this row. */
  counter_type?: string;
  note?: string;
  in_audubon_list?: boolean;
  /** Undefined when the file does not say; the stored value stays. */
  availability?: Availability;
  /** `HH:MM`. A row with either time is a partial day, and its window replaces the stored one. */
  available_from?: string;
  available_to?: string;
  /** The season's choice. Undefined when the file does not say. */
  travel_preference?: TravelPreference;
}

export interface ImportOptions {
  /** RSVP for a person new to this season whose row has none. */
  readonly defaultRsvp?: string;
  /** False: the file only adds people and season records, and never changes ones that exist. */
  readonly updateExisting: boolean;
  /** True: the file's emails become the circle's current list, and every other email leaves it. */
  readonly isCurrentList: boolean;
}

export interface RolloverOptions {
  /** True: people who had an area last season keep their areas and leader marks, with their RSVP reset to no response. */
  readonly carryAssignments: boolean;
}

export interface CircleInput {
  code: string;
  name: string;
  state_province?: string | null;
  center_lat: number;
  center_lng: number;
  radius_miles?: number;
  count_date?: string | null;
  audubon_url?: string | null;
  setActive?: boolean;
}

export interface CircleInfoInput {
  results_email?: string | null;
  /** Absent means email. */
  effort_share?: EffortShareKind;
  effort_form_url?: string | null;
  count_date?: string | null;
  audubon_url?: string | null;
}

export interface BoundaryInput {
  code: string;
  name: string;
  geometry: { readonly type: string; readonly coordinates: unknown };
  isOuterCircle?: boolean;
}

/** One party's line of the count sheet. */
export interface Party {
  readonly party_id: string;
  readonly area_code: string;
  /** Milliseconds since the epoch */
  readonly start_time: number;
  /** Milliseconds since the epoch */
  readonly stop_time: number;
  readonly participants: number;
  readonly car_hours: number;
  readonly foot_hours: number;
  readonly feeder_hours: number;
  readonly car_miles: number;
  readonly foot_miles: number;
}

/** An area's effort for the season, summed over its parties. */
export interface AreaPartyTotals {
  readonly area: string;
  readonly parties: number;
  readonly participants: number;
  readonly car_hours: number;
  readonly foot_hours: number;
  readonly feeder_hours: number;
  readonly car_miles: number;
  readonly foot_miles: number;
}

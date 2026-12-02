import { isPlainEmail } from '../services/plainEmail.ts';
import {
  EbirdUsernameInUseError,
  EmailInUseError,
  LastEmailRemovalError,
  MergeAcrossCirclesError,
  MergeSamePersonError,
  PersonEmailNotFoundError,
  PersonEmailNotPlainError,
  PersonNameRequiredError,
  PersonNotFoundError,
  PrimaryEmailRemovalError,
  StatusReasonRequiredError,
} from './errors.ts';
import type { DbClient, Queryable } from './queryable.ts';
import type { MergeCandidate, MergeChoices, MergeSide, PersonDetailsInput, RosterStatusChange } from './types.ts';

interface OtherPerson {
  id: number;
  full_name: string;
}

function blankToNull(text: string | null): string | null {
  const trimmed = text?.trim() ?? '';
  return trimmed === '' ? null : trimmed;
}

/** @throws PersonNotFoundError */
export async function circleOf(tx: Queryable, personId: number): Promise<string> {
  const res = await tx.query<{ circle_code: string }>('SELECT circle_code FROM public.people WHERE id = $1', [personId]);
  const row = res.rows[0];
  if (!row) throw new PersonNotFoundError(personId);
  return row.circle_code;
}

/** @throws PersonNameRequiredError, PersonNotFoundError, EbirdUsernameInUseError naming the person who has it */
export async function updatePerson(db: DbClient, personId: number, details: PersonDetailsInput): Promise<void> {
  const fullName = details.full_name.trim();
  if (!fullName) throw new PersonNameRequiredError(personId);
  const ebirdUsername = blankToNull(details.ebird_username);
  await db.transaction(async (tx) => {
    const circleCode = await circleOf(tx, personId);
    if (ebirdUsername) {
      // citext's own = sits in the extensions schema, off the search path, so a plain = compares case-sensitively.
      const other = await tx.query<OtherPerson>(
        'SELECT id, full_name FROM public.people WHERE circle_code = $1 AND lower(ebird_username::TEXT) = lower($2) AND id <> $3',
        [circleCode, ebirdUsername, personId]
      );
      if (other.rows[0]) throw new EbirdUsernameInUseError(ebirdUsername, other.rows[0].id, other.rows[0].full_name);
    }
    await tx.query(
      `UPDATE public.people
       SET full_name = $2, phone = $3, ebird_username = $4, travel_preference = $5::public.travel_preference
       WHERE id = $1`,
      [personId, fullName, blankToNull(details.phone), ebirdUsername, details.travel_preference]
    );
  });
}

/**
 * Sets the person's roster status and records the change in their status history. A status equal to the current one changes nothing.
 * @throws StatusReasonRequiredError, PersonNotFoundError
 */
export async function setRosterStatus(db: DbClient, personId: number, change: RosterStatusChange): Promise<void> {
  const reason = change.reason.trim();
  if (!reason) throw new StatusReasonRequiredError(personId);
  await db.transaction(async (tx) => {
    const circleCode = await circleOf(tx, personId);
    const updated = await tx.query(
      `UPDATE public.people SET roster_status = $2::public.roster_status
       WHERE id = $1 AND roster_status <> $2::public.roster_status
       RETURNING id`,
      [personId, change.status]
    );
    if (updated.rows.length === 0) return;
    await tx.query(
      `INSERT INTO public.person_status_history (circle_code, person_id, status, changed_on, reason)
       VALUES ($1, $2, $3::public.roster_status, $4::DATE, $5)`,
      [circleCode, personId, change.status, change.changed_on, reason]
    );
  });
}

/**
 * Adds an email to the person, not primary unless it is their only one.
 * @throws PersonEmailNotPlainError, PersonNotFoundError, EmailInUseError naming the person who has it
 */
export async function addEmail(db: DbClient, personId: number, email: string): Promise<void> {
  const address = email.trim().toLowerCase();
  if (!isPlainEmail(address)) throw new PersonEmailNotPlainError(email);
  await db.transaction(async (tx) => {
    const circleCode = await circleOf(tx, personId);
    const owner = await tx.query<OtherPerson>(
      `SELECT p.id, p.full_name FROM public.person_emails e
       JOIN public.people p ON p.id = e.person_id
       WHERE e.circle_code = $1 AND lower(e.email::TEXT) = lower($2)`,
      [circleCode, address]
    );
    if (owner.rows[0]) throw new EmailInUseError(address, owner.rows[0].id, owner.rows[0].full_name);
    await tx.query(
      `INSERT INTO public.person_emails (circle_code, person_id, email, is_primary)
       VALUES ($1, $2, $3, NOT EXISTS (SELECT 1 FROM public.person_emails WHERE person_id = $2))`,
      [circleCode, personId, address]
    );
  });
}

/** @throws PersonEmailNotFoundError, LastEmailRemovalError, PrimaryEmailRemovalError */
export async function removeEmail(db: DbClient, personId: number, emailId: number): Promise<void> {
  await db.transaction(async (tx) => {
    const emails = await tx.query<{ id: number; is_primary: boolean }>(
      'SELECT id, is_primary FROM public.person_emails WHERE person_id = $1',
      [personId]
    );
    const target = emails.rows.find((row) => row.id === emailId);
    if (!target) throw new PersonEmailNotFoundError(personId, emailId);
    if (emails.rows.length === 1) throw new LastEmailRemovalError(personId);
    if (target.is_primary) throw new PrimaryEmailRemovalError(personId);
    await tx.query('DELETE FROM public.person_emails WHERE id = $1', [emailId]);
  });
}

interface EmailMarkSql {
  /** Clears the mark from the person's other emails. $1 is the person, $2 the email. */
  readonly clear: string;
  /** Sets the mark on the email and returns its id. $1 is the person, $2 the email. */
  readonly set: string;
}

const PRIMARY_MARK: EmailMarkSql = {
  clear: 'UPDATE public.person_emails SET is_primary = FALSE WHERE person_id = $1 AND is_primary AND id <> $2',
  set: 'UPDATE public.person_emails SET is_primary = TRUE WHERE person_id = $1 AND id = $2 RETURNING id',
};

// Marked as chosen, so a later current-list import never moves it.
const GROUP_MARK: EmailMarkSql = {
  clear: `UPDATE public.person_emails SET is_group_email = FALSE, is_group_email_chosen = FALSE
          WHERE person_id = $1 AND is_group_email AND id <> $2`,
  set: `UPDATE public.person_emails SET is_group_email = TRUE, is_group_email_chosen = TRUE
        WHERE person_id = $1 AND id = $2 RETURNING id`,
};

/** Moves a one-per-person mark to `emailId`. The partial unique index needs the old mark cleared before the new one is set. */
async function moveEmailMark(db: DbClient, personId: number, emailId: number, mark: EmailMarkSql): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.query(mark.clear, [personId, emailId]);
    const marked = await tx.query(mark.set, [personId, emailId]);
    if (marked.rows.length === 0) throw new PersonEmailNotFoundError(personId, emailId);
  });
}

/** @returns the other people in the person's circle, by name */
export async function getMergeCandidates(db: Queryable, personId: number): Promise<MergeCandidate[]> {
  const res = await db.query<MergeCandidate>(
    `SELECT other.id AS person_id, other.full_name, e.email::TEXT AS email
     FROM public.people me
     JOIN public.people other ON other.circle_code = me.circle_code AND other.id <> me.id
     LEFT JOIN public.person_emails e ON e.person_id = other.id AND e.is_primary
     WHERE me.id = $1
     ORDER BY other.full_name, other.id`,
    [personId]
  );
  return res.rows;
}

interface MergingPerson {
  circle_code: string;
  full_name: string;
  ebird_username: string | null;
}

/** @throws PersonNotFoundError */
async function mergingPerson(tx: Queryable, personId: number): Promise<MergingPerson> {
  const res = await tx.query<MergingPerson>(
    'SELECT circle_code, full_name, ebird_username::TEXT AS ebird_username FROM public.people WHERE id = $1',
    [personId]
  );
  const row = res.rows[0];
  if (!row) throw new PersonNotFoundError(personId);
  return row;
}

/** Folds one season record into another of the same season: areas join, a leader mark from either stays, and companion links move. */
async function foldParticipation(tx: Queryable, intoId: number, fromId: number): Promise<void> {
  await tx.query(
    `INSERT INTO public.participation_areas (circle_code, count_year, participation_id, area_code, is_area_leader)
     SELECT circle_code, count_year, $1, area_code, is_area_leader
     FROM public.participation_areas WHERE participation_id = $2
     ON CONFLICT (participation_id, area_code)
     DO UPDATE SET is_area_leader = public.participation_areas.is_area_leader OR EXCLUDED.is_area_leader`,
    [intoId, fromId]
  );
  // A link between the two records would link the kept one to itself, so it is dropped.
  await tx.query(
    `INSERT INTO public.participation_companions (circle_code, count_year, participation_id, companion_participation_id)
     SELECT pc.circle_code, pc.count_year, LEAST($1::BIGINT, other.id), GREATEST($1::BIGINT, other.id)
     FROM public.participation_companions pc
     CROSS JOIN LATERAL (
       SELECT CASE WHEN pc.participation_id = $2 THEN pc.companion_participation_id ELSE pc.participation_id END AS id
     ) other
     WHERE $2 IN (pc.participation_id, pc.companion_participation_id) AND other.id <> $1
     ON CONFLICT DO NOTHING`,
    [intoId, fromId]
  );
  await tx.query('DELETE FROM public.participations WHERE id = $1', [fromId]);
}

/** Leaves one season record per season: the one whose RSVP the compiler chose holds both. */
async function foldSharedSeasons(tx: Queryable, keptId: number, droppedId: number, droppedRsvpYears: readonly number[]): Promise<void> {
  const shared = await tx.query<{ count_year: number; kept_participation: number; dropped_participation: number }>(
    `SELECT k.count_year, k.id AS kept_participation, d.id AS dropped_participation
     FROM public.participations k
     JOIN public.participations d ON d.circle_code = k.circle_code AND d.count_year = k.count_year
     WHERE k.person_id = $1 AND d.person_id = $2`,
    [keptId, droppedId]
  );
  for (const season of shared.rows) {
    if (droppedRsvpYears.includes(Number(season.count_year))) {
      await foldParticipation(tx, season.dropped_participation, season.kept_participation);
    } else {
      await foldParticipation(tx, season.kept_participation, season.dropped_participation);
    }
  }
}

function mergedEbirdUsername(kept: MergingPerson, dropped: MergingPerson, from: MergeSide): string | null {
  if (from === 'dropped') return dropped.ebird_username ?? kept.ebird_username;
  return kept.ebird_username ?? dropped.ebird_username;
}

/**
 * Merges two records of one person into the kept one and deletes the other. The kept person's details,
 * primary email, and Google Group email win; the other's fill what the kept person lacks.
 * @throws MergeSamePersonError, PersonNotFoundError, MergeAcrossCirclesError
 */
export async function mergePeople(db: DbClient, keptId: number, droppedId: number, choices: MergeChoices): Promise<void> {
  if (keptId === droppedId) throw new MergeSamePersonError(keptId);
  await db.transaction(async (tx) => {
    const kept = await mergingPerson(tx, keptId);
    const dropped = await mergingPerson(tx, droppedId);
    if (kept.circle_code !== dropped.circle_code) throw new MergeAcrossCirclesError(keptId, droppedId);

    await foldSharedSeasons(tx, keptId, droppedId, choices.dropped_rsvp_years);
    await tx.query('UPDATE public.participations SET person_id = $1 WHERE person_id = $2', [keptId, droppedId]);
    await tx.query(
      `UPDATE public.person_emails
       SET person_id = $1, is_primary = FALSE,
           is_group_email = is_group_email AND NOT kept.has_group, is_group_email_chosen = is_group_email_chosen AND NOT kept.has_group
       FROM (SELECT EXISTS (SELECT 1 FROM public.person_emails WHERE person_id = $1 AND is_group_email) AS has_group) kept
       WHERE person_id = $2`,
      [keptId, droppedId]
    );
    await tx.query('UPDATE public.notes SET person_id = $1 WHERE person_id = $2', [keptId, droppedId]);
    await tx.query('UPDATE public.person_status_history SET person_id = $1 WHERE person_id = $2', [keptId, droppedId]);

    // The username is unique per circle, so the dropped person gives it up before the kept person can take it.
    await tx.query('UPDATE public.people SET ebird_username = NULL WHERE id = $1', [droppedId]);
    await tx.query(
      `UPDATE public.people k
       SET ebird_username = $3,
           phone = COALESCE(k.phone, d.phone),
           mailing_address = COALESCE(k.mailing_address, d.mailing_address),
           experience_level = COALESCE(k.experience_level, d.experience_level),
           travel_preference = COALESCE(k.travel_preference, d.travel_preference),
           first_year_participated = LEAST(k.first_year_participated, d.first_year_participated)
       FROM public.people d
       WHERE k.id = $1 AND d.id = $2`,
      [keptId, droppedId, mergedEbirdUsername(kept, dropped, choices.ebird_username_from)]
    );
    await tx.query(
      `INSERT INTO public.notes (circle_code, person_id, author, body)
       VALUES ($1, $2, 'compiler', $3)`,
      [kept.circle_code, keptId, `Merged from ${dropped.full_name}`]
    );
    await tx.query('DELETE FROM public.people WHERE id = $1', [droppedId]);
  });
}

/** @throws PersonEmailNotFoundError */
export function setPrimaryEmail(db: DbClient, personId: number, emailId: number): Promise<void> {
  return moveEmailMark(db, personId, emailId, PRIMARY_MARK);
}

/**
 * Marks the email the person uses on the Google Group, as the compiler's choice.
 * @throws PersonEmailNotFoundError
 */
export function setGroupEmail(db: DbClient, personId: number, emailId: number): Promise<void> {
  return moveEmailMark(db, personId, emailId, GROUP_MARK);
}

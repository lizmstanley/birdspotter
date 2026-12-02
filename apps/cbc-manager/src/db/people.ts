import { isPlainEmail } from '../services/plainEmail.ts';
import {
  EbirdUsernameInUseError,
  EmailInUseError,
  LastEmailRemovalError,
  PersonEmailNotFoundError,
  PersonEmailNotPlainError,
  PersonNameRequiredError,
  PersonNotFoundError,
  PrimaryEmailRemovalError,
  StatusReasonRequiredError,
} from './errors.ts';
import type { DbClient, Queryable } from './queryable.ts';
import type { PersonDetailsInput, RosterStatusChange } from './types.ts';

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

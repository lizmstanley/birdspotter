import { normalizeCounterType, normalizeRsvp } from '../services/importPreview.ts';
import { ensureArea } from './areas.ts';
import { ImportedTimeWindowError, MissingDefaultRsvpError } from './errors.ts';
import { addParticipationArea } from './participationAreas.ts';
import { isTimeOfDay, isWindowInOrder } from './participations.ts';
import { recordStartingStatus } from './personStatusHistory.ts';
import type { DbClient, Queryable } from './queryable.ts';
import { currentSeasonOf } from './seasons.ts';
import type { ImportedParticipantRow, ImportOptions } from './types.ts';

/** Deletes a circle's people and everything that references them, children first. */
export async function deleteRosterRows(tx: Queryable, circleCode: string): Promise<void> {
  await tx.query('DELETE FROM public.notes WHERE circle_code = $1', [circleCode]);
  await tx.query('DELETE FROM public.participations WHERE circle_code = $1', [circleCode]);
  await tx.query('DELETE FROM public.person_emails WHERE circle_code = $1', [circleCode]);
  await tx.query('DELETE FROM public.people WHERE circle_code = $1', [circleCode]);
}

export async function clearCircleRoster(db: DbClient, circleCode: string): Promise<void> {
  await db.transaction((tx) => deleteRosterRows(tx, circleCode));
}

async function storedRsvp(
  tx: Queryable,
  circleCode: string,
  countYear: number,
  personId: number
): Promise<string | undefined> {
  const res = await tx.query<{ rsvp_status: string }>(
    `SELECT rsvp_status FROM public.participations
     WHERE circle_code = $1 AND count_year = $2 AND person_id = $3`,
    [circleCode, countYear, personId]
  );
  return res.rows[0]?.rsvp_status;
}

async function prepareSeasonForImport(tx: Queryable, circleCode: string, isCurrentList: boolean): Promise<number> {
  const currentYear = await currentSeasonOf(tx, circleCode);
  await tx.query(
    `INSERT INTO public.count_years (circle_code, year, is_current)
     VALUES ($1, $2, TRUE)
     ON CONFLICT (circle_code, year) DO NOTHING`,
    [circleCode, currentYear]
  );
  if (isCurrentList) {
    await tx.query('UPDATE public.person_emails SET on_current_list = FALSE WHERE circle_code = $1', [circleCode]);
  }
  return currentYear;
}

interface EmailListFlags {
  inAudubonList: boolean;
  onCurrentList: boolean;
}

/**
 * After a current-list import: a person with an email on the list, whose Google Group mark came from an earlier list and is not on
 * this one, loses it. Each listed person with no mark then gets their primary listed email, else their oldest listed one.
 * A mark the compiler chose never moves.
 */
async function markListedGroupEmails(tx: Queryable, circleCode: string): Promise<void> {
  // Two statements: the one-per-person index needs the old mark gone before the new one is set.
  await tx.query(
    `UPDATE public.person_emails AS g SET is_group_email = FALSE
     WHERE g.circle_code = $1 AND g.is_group_email AND NOT g.is_group_email_chosen AND NOT g.on_current_list
       AND EXISTS (SELECT 1 FROM public.person_emails AS e WHERE e.person_id = g.person_id AND e.on_current_list)`,
    [circleCode]
  );
  await tx.query(
    `UPDATE public.person_emails SET is_group_email = TRUE
     WHERE id IN (
       SELECT DISTINCT ON (e.person_id) e.id FROM public.person_emails AS e
       WHERE e.circle_code = $1 AND e.on_current_list
         AND NOT EXISTS (SELECT 1 FROM public.person_emails AS g WHERE g.person_id = e.person_id AND g.is_group_email)
       ORDER BY e.person_id, e.is_primary DESC, e.id
     )`,
    [circleCode]
  );
}

async function upsertPersonByEmail(
  tx: Queryable,
  circleCode: string,
  email: string,
  fullName: string,
  flags: EmailListFlags
): Promise<number> {
  const existing = await tx.query<{ person_id: number }>(
    'SELECT person_id FROM public.person_emails WHERE circle_code = $1 AND email = $2 LIMIT 1',
    [circleCode, email]
  );
  if (existing.rows[0]) {
    await tx.query(
      `UPDATE public.person_emails
       SET in_audubon_list = in_audubon_list OR $3, on_current_list = on_current_list OR $4
       WHERE circle_code = $1 AND email = $2`,
      [circleCode, email, flags.inAudubonList, flags.onCurrentList]
    );
    return existing.rows[0].person_id;
  }

  const inserted = await tx.query<{ id: number }>(
    `INSERT INTO public.people (circle_code, full_name, roster_status)
     VALUES ($1, $2, 'active')
     RETURNING id`,
    [circleCode, fullName]
  );
  const personId = inserted.rows[0].id;
  await recordStartingStatus(tx, [personId]);
  await tx.query(
    `INSERT INTO public.person_emails (circle_code, person_id, email, is_primary, in_audubon_list, on_current_list)
     VALUES ($1, $2, $3, TRUE, $4, $5)
     ON CONFLICT (circle_code, email) DO NOTHING`,
    [circleCode, personId, email, flags.inAudubonList, flags.onCurrentList]
  );
  return personId;
}

/**
 * @returns the row's partial-day window, or null when the row gives no time
 * @throws ImportedTimeWindowError when a time is not `HH:MM` or the window ends before it starts
 */
function fileTimeWindow(email: string, row: ImportedParticipantRow): { from: string | null; to: string | null } | null {
  const from = row.available_from ?? null;
  const to = row.available_to ?? null;
  if (from === null && to === null) return null;
  const isEachTimeValid = [from, to].every((time) => time === null || isTimeOfDay(time));
  if (!isEachTimeValid || !isWindowInOrder(from, to)) throw new ImportedTimeWindowError(email);
  return { from, to };
}

interface ImportTarget {
  circleCode: string;
  currentYear: number;
  personId: number;
  email: string;
}

async function upsertParticipation(
  tx: Queryable,
  target: ImportTarget,
  row: ImportedParticipantRow,
  areaCode: string | null,
  options: ImportOptions
): Promise<void> {
  const { circleCode, currentYear, personId } = target;
  const fileRsvp = row.rsvp_status ? normalizeRsvp(row.rsvp_status) : null;
  const fileCounterType = row.counter_type ? normalizeCounterType(row.counter_type) : null;
  const newRsvp = fileRsvp ?? (await storedRsvp(tx, circleCode, currentYear, personId)) ?? options.defaultRsvp;
  if (!newRsvp) throw new MissingDefaultRsvpError(target.email);

  // A value the file does not give keeps the one already stored. A file window replaces both stored times.
  const fileWindow = fileTimeWindow(target.email, row);
  const fileAvailability = fileWindow ? 'partial' : (row.availability ?? null);
  const saved = await tx.query<{ id: number }>(
    `INSERT INTO public.participations (
        circle_code, count_year, person_id, rsvp_status, counter_type,
        availability, available_from, available_to, travel_preference
     )
     VALUES (
        $1, $2, $3, $4::public.rsvp_status, $5::public.counter_type, $9::public.availability,
        CASE WHEN $9::public.availability = 'partial' THEN $10::TIME END,
        CASE WHEN $9::public.availability = 'partial' THEN $11::TIME END,
        $12::public.travel_preference
     )
     ON CONFLICT (circle_code, count_year, person_id) DO UPDATE SET
        rsvp_status = COALESCE($6::public.rsvp_status, public.participations.rsvp_status),
        counter_type = COALESCE($7::public.counter_type, public.participations.counter_type),
        availability = COALESCE($9::public.availability, public.participations.availability),
        available_from = CASE
          WHEN COALESCE($9::public.availability, public.participations.availability) IS DISTINCT FROM 'partial' THEN NULL
          WHEN $13::BOOLEAN THEN $10::TIME
          ELSE public.participations.available_from
        END,
        available_to = CASE
          WHEN COALESCE($9::public.availability, public.participations.availability) IS DISTINCT FROM 'partial' THEN NULL
          WHEN $13::BOOLEAN THEN $11::TIME
          ELSE public.participations.available_to
        END,
        travel_preference = COALESCE($12::public.travel_preference, public.participations.travel_preference)
     WHERE $8::BOOLEAN
     RETURNING id`,
    [
      circleCode,
      currentYear,
      personId,
      newRsvp,
      fileCounterType ?? 'field',
      fileRsvp,
      fileCounterType,
      options.updateExisting,
      fileAvailability,
      fileWindow?.from ?? null,
      fileWindow?.to ?? null,
      row.travel_preference ?? null,
      fileWindow !== null,
    ]
  );
  // The file's area joins the person's areas for the season; it never takes one away.
  const participationId = saved.rows[0]?.id;
  if (participationId && areaCode) await addParticipationArea(tx, participationId, areaCode);
}

async function addNoteOnce(tx: Queryable, target: ImportTarget, areaCode: string | null, body: string): Promise<void> {
  // Importing the same file again must not repeat the note.
  await tx.query(
    `INSERT INTO public.notes (circle_code, person_id, area_code, count_year, author, category, body, is_pinned)
     SELECT $1, $2, $3::TEXT, $4::SMALLINT, 'compiler', 'general', $5::TEXT, FALSE
     WHERE NOT EXISTS (
       SELECT 1 FROM public.notes
       WHERE circle_code = $1 AND person_id = $2 AND count_year = $4::SMALLINT AND author = 'compiler' AND body = $5::TEXT
     )`,
    [target.circleCode, target.personId, areaCode, target.currentYear, body]
  );
}

/** @returns whether the row was imported; a row without a usable email is skipped. */
async function importRow(
  tx: Queryable,
  circleCode: string,
  currentYear: number,
  row: ImportedParticipantRow,
  options: ImportOptions
): Promise<boolean> {
  const email = row.email.trim().toLowerCase();
  const fullName = row.full_name.trim() || email.split('@')[0];
  if (!email || !email.includes('@')) return false;

  const fileAreaCode = row.area_code?.trim() || null;
  const areaCode = fileAreaCode ? await ensureArea(tx, circleCode, fileAreaCode) : null;
  const personId = await upsertPersonByEmail(tx, circleCode, email, fullName, {
    inAudubonList: Boolean(row.in_audubon_list),
    onCurrentList: options.isCurrentList,
  });
  const target: ImportTarget = { circleCode, currentYear, personId, email };
  await upsertParticipation(tx, target, row, areaCode, options);
  const note = row.note?.trim();
  if (note) await addNoteOnce(tx, target, areaCode, note);
  return true;
}

export async function importParticipants(
  db: DbClient,
  circleCode: string,
  rows: ImportedParticipantRow[],
  options: ImportOptions
): Promise<{ imported: number }> {
  let imported = 0;
  await db.transaction(async (tx) => {
    const currentYear = await prepareSeasonForImport(tx, circleCode, options.isCurrentList);
    for (const row of rows) {
      if (await importRow(tx, circleCode, currentYear, row, options)) imported += 1;
    }
    if (options.isCurrentList) await markListedGroupEmails(tx, circleCode);
  });
  return { imported };
}

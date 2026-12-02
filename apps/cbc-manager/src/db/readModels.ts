import type {
  AssignmentRow,
  OpenAreaRow,
  PersonHistory,
  PersonNote,
  PossibleOutreachRow,
  ReminderRow,
} from './types.ts';
import type { DbClient } from './queryable.ts';

export async function getAssignments(db: DbClient, circleCode: string): Promise<AssignmentRow[]> {
  return (
    await db.query<AssignmentRow>(
      'SELECT * FROM public.v_current_assignments WHERE circle_code = $1',
      [circleCode]
    )
  ).rows;
}

export async function getPersonHistory(db: DbClient, personId: number): Promise<PersonHistory | null> {
  const person = await db.query<PersonHistory['person']>(
    `SELECT pe.id, pe.full_name, pe.roster_status::TEXT AS roster_status, pe.experience_level, pe.phone,
            pe.ebird_username::TEXT AS ebird_username, pe.travel_preference::TEXT AS travel_preference,
            pe.first_year_participated, cy.year AS current_year,
            ARRAY(SELECT y.year FROM public.count_years y WHERE y.circle_code = pe.circle_code ORDER BY y.year DESC)
              AS circle_seasons
     FROM public.people pe
     LEFT JOIN public.count_years cy ON cy.circle_code = pe.circle_code AND cy.is_current
     WHERE pe.id = $1`,
    [personId]
  );
  if (!person.rows[0]) return null;
  const [emails, statusHistory, seasons, notes] = await Promise.all([
    db.query<PersonHistory['emails'][number]>(
      `SELECT id, email::TEXT AS email, is_primary, is_group_email, is_group_email_chosen, on_current_list, in_audubon_list
       FROM public.person_emails WHERE person_id = $1
       ORDER BY is_primary DESC, email`,
      [personId]
    ),
    db.query<PersonHistory['status_history'][number]>(
      `SELECT id, status::TEXT AS status, changed_on::TEXT AS changed_on, reason
       FROM public.person_status_history WHERE person_id = $1
       ORDER BY id DESC`,
      [personId]
    ),
    db.query<Omit<PersonHistory['seasons'][number], 'notes'>>(
      `SELECT y.count_year, p.id AS participation_id, COALESCE(p.rsvp_status::TEXT, 'no record') AS rsvp_status,
              COALESCE((
                SELECT JSON_AGG(
                  JSON_BUILD_OBJECT('area_code', pa.area_code, 'is_area_leader', pa.is_area_leader)
                  ORDER BY a.sort_order, pa.area_code
                )
                FROM public.participation_areas pa
                JOIN public.areas a ON a.circle_code = pa.circle_code AND a.code = pa.area_code
                WHERE pa.participation_id = p.id
              ), '[]'::JSON) AS areas,
              p.counter_type::TEXT AS counter_type, p.preferred_area_codes,
              p.availability::TEXT AS availability,
              TO_CHAR(p.available_from, 'HH24:MI') AS available_from,
              TO_CHAR(p.available_to, 'HH24:MI') AS available_to,
              p.travel_preference::TEXT AS travel_preference,
              COALESCE((
                SELECT JSON_AGG(
                  JSON_BUILD_OBJECT('participation_id', cp.id, 'person_id', cpe.id, 'full_name', cpe.full_name)
                  ORDER BY cpe.full_name, cp.id
                )
                FROM public.participation_companions pc
                JOIN public.participations cp
                  ON cp.id = CASE WHEN pc.participation_id = p.id THEN pc.companion_participation_id ELSE pc.participation_id END
                JOIN public.people cpe ON cpe.id = cp.person_id
                WHERE p.id IN (pc.participation_id, pc.companion_participation_id)
              ), '[]'::JSON) AS linked_companions
       FROM (
         SELECT count_year FROM public.participations WHERE person_id = $1
         UNION
         SELECT count_year FROM public.notes WHERE person_id = $1 AND count_year IS NOT NULL
       ) y
       LEFT JOIN public.participations p ON p.person_id = $1 AND p.count_year = y.count_year
       ORDER BY y.count_year DESC`,
      [personId]
    ),
    db.query<PersonNote>(
      `SELECT id, count_year, author::TEXT AS author, category::TEXT AS category, body, is_pinned
       FROM public.notes WHERE person_id = $1
       ORDER BY is_pinned DESC, id`,
      [personId]
    ),
  ]);
  return {
    person: person.rows[0],
    emails: emails.rows,
    status_history: statusHistory.rows,
    seasons: seasons.rows.map((season) => ({
      ...season,
      notes: notes.rows.filter((note) => note.count_year === season.count_year),
    })),
    person_notes: notes.rows.filter((note) => note.count_year === null),
  };
}

export async function getOpenAreas(db: DbClient, circleCode: string): Promise<OpenAreaRow[]> {
  return (
    await db.query<OpenAreaRow>(
      'SELECT * FROM public.v_open_areas WHERE circle_code = $1',
      [circleCode]
    )
  ).rows;
}

export async function getNeedsReminder(db: DbClient, circleCode: string): Promise<ReminderRow[]> {
  return (
    await db.query<ReminderRow>(
      'SELECT * FROM public.v_needs_reminder WHERE circle_code = $1',
      [circleCode]
    )
  ).rows;
}

export async function getPossibleOutreach(db: DbClient, circleCode: string): Promise<PossibleOutreachRow[]> {
  return (
    await db.query<PossibleOutreachRow>(
      `SELECT circle_code, person_id, full_name, roster_status, reason, email, old_emails,
              last_year_counted, warnings
       FROM public.v_possible_outreach WHERE circle_code = $1`,
      [circleCode]
    )
  ).rows;
}

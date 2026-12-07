import { CBC_CIRCLE_RADIUS_MILES } from '../services/cbcCircle.ts';
import { isEffortFormUrl, type EffortShareKind } from '../services/effortShare.ts';
import { isPlainEmail } from '../services/plainEmail.ts';
import { computeSortOrder } from './areas.ts';
import { BackupFormatError } from './errors.ts';
import { assertPeopleHaveEmail, backfillPrimaryEmails } from './personEmails.ts';
import { recordStartingStatus } from './personStatusHistory.ts';
import { deleteRosterRows } from './roster.ts';
import type { DbClient, Queryable } from './queryable.ts';

type BackupRow = Record<string, unknown>;

const BACKUP_TABLES = [
  'saved_circles',
  'count_years',
  'areas',
  'people',
  'person_status_history',
  'person_emails',
  'participations',
  'participation_areas',
  'participation_companions',
  'notes',
  'circle_boundaries',
  'area_results',
  'parties',
] as const;

type BackupTable = (typeof BACKUP_TABLES)[number];

function isRecord(value: unknown): value is BackupRow {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseBackup(jsonText: string): Partial<Record<BackupTable, BackupRow[]>> {
  let data: unknown;
  try {
    data = JSON.parse(jsonText);
  } catch (err) {
    throw new BackupFormatError(null, err);
  }
  if (!isRecord(data)) throw new BackupFormatError(null);
  const tables: Partial<Record<BackupTable, BackupRow[]>> = {};
  for (const table of BACKUP_TABLES) {
    const rows = data[table];
    if (rows === undefined) continue;
    if (!Array.isArray(rows) || !rows.every(isRecord)) throw new BackupFormatError(table);
    tables[table] = rows;
  }
  return tables;
}

async function restoreAreaResults(
  tx: Queryable,
  areaResults: Array<Record<string, unknown>> | undefined,
  areas: Array<Record<string, unknown>>
): Promise<void> {
  if (areaResults) {
    for (const r of areaResults) {
      await tx.query(
        `INSERT INTO public.area_results (circle_code, count_year, area_code)
         VALUES ($1, $2, $3)
         ON CONFLICT DO NOTHING`,
        [String(r.circle_code), Number(r.count_year), String(r.area_code)]
      );
    }
    return;
  }
  // Backups made before results were tracked by season carry one flag per area.
  for (const a of areas.filter((area) => area.results_received === true)) {
    await tx.query(
      `INSERT INTO public.area_results (circle_code, count_year, area_code)
       SELECT circle_code, year, $2 FROM public.count_years WHERE circle_code = $1 AND is_current
       ON CONFLICT DO NOTHING`,
      [String(a.circle_code), String(a.code)]
    );
  }
}

function optionalBoolean(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null;
}

export async function exportJsonBackup(db: DbClient): Promise<string> {
  const [
    circles, areas, people, statusHistory, emails, years, participations, participationAreas, companions, notes,
    boundaries, areaResults, parties,
  ] = await Promise.all([
    db.query('SELECT * FROM public.saved_circles ORDER BY name'),
    db.query('SELECT * FROM public.areas ORDER BY circle_code, sort_order, code'),
    db.query('SELECT * FROM public.people ORDER BY circle_code, id'),
    db.query(
      `SELECT id, circle_code, person_id, status, changed_on, reason, created_at
       FROM public.person_status_history ORDER BY circle_code, person_id, id`
    ),
    db.query('SELECT * FROM public.person_emails ORDER BY circle_code, id'),
    db.query('SELECT * FROM public.count_years ORDER BY circle_code, year'),
    db.query('SELECT * FROM public.participations ORDER BY circle_code, count_year, id'),
    db.query(
      `SELECT circle_code, count_year, participation_id, area_code, is_area_leader
       FROM public.participation_areas ORDER BY circle_code, count_year, participation_id, area_code`
    ),
    db.query(
      `SELECT circle_code, count_year, participation_id, companion_participation_id
       FROM public.participation_companions ORDER BY circle_code, count_year, participation_id, companion_participation_id`
    ),
    db.query('SELECT * FROM public.notes ORDER BY circle_code, id'),
    db.query('SELECT * FROM public.circle_boundaries ORDER BY circle_code, sort_order, area_code'),
    db.query('SELECT * FROM public.area_results ORDER BY circle_code, count_year, area_code'),
    db.query('SELECT * FROM public.parties ORDER BY circle_code, count_year, area_code, start_time, party_id'),
  ]);
  return JSON.stringify(
    {
      exported_at: new Date().toISOString(),
      saved_circles: circles.rows,
      areas: areas.rows,
      count_years: years.rows,
      people: people.rows,
      person_status_history: statusHistory.rows,
      person_emails: emails.rows,
      participations: participations.rows,
      participation_areas: participationAreas.rows,
      participation_companions: companions.rows,
      notes: notes.rows,
      circle_boundaries: boundaries.rows,
      area_results: areaResults.rows,
      parties: parties.rows,
    },
    null,
    2
  );
}

/**
 * @returns nulls for a backup made before the choice existed, which keeps the saved choice; a choice the app would
 * refuse to save restores as email
 */
function restoredEffortShare(circle: BackupRow): [EffortShareKind, string | null] | [null, null] {
  if (!Object.hasOwn(circle, 'effort_share')) return [null, null];
  const url = typeof circle.effort_form_url === 'string' && isEffortFormUrl(circle.effort_form_url) ? circle.effort_form_url : null;
  const share = circle.effort_share;
  if (share === 'none') return ['none', url];
  if (share === 'form' && url) return ['form', url];
  return ['email', url];
}

async function restoreCircles(tx: Queryable, circles: readonly BackupRow[]): Promise<number> {
  let restored = 0;
  for (const c of circles) {
    const code = String(c.code ?? '').trim().toUpperCase();
    if (!code) continue;
    restored += 1;
    if (c.is_active) {
      await tx.query('UPDATE public.saved_circles SET is_active = FALSE WHERE is_active = TRUE');
    }
    await tx.query(
      `INSERT INTO public.saved_circles (
          code, name, state_province, center_lat, center_lng, radius_miles, is_favorite, is_active,
          results_email, count_date, audubon_url, effort_share, effort_form_url
       ) VALUES ($1, $2, $3, $4, $5, $6, TRUE, $7, $8, $9, $10, COALESCE($11, 'email'), $12)
       ON CONFLICT (code) DO UPDATE SET
          name = EXCLUDED.name,
          state_province = COALESCE(EXCLUDED.state_province, public.saved_circles.state_province),
          results_email = COALESCE(EXCLUDED.results_email, public.saved_circles.results_email),
          count_date = COALESCE(EXCLUDED.count_date, public.saved_circles.count_date),
          audubon_url = COALESCE(EXCLUDED.audubon_url, public.saved_circles.audubon_url),
          effort_share = COALESCE($11, public.saved_circles.effort_share),
          effort_form_url = CASE WHEN $11 IS NULL THEN public.saved_circles.effort_form_url ELSE $12 END,
          is_active = CASE WHEN $7 THEN TRUE ELSE public.saved_circles.is_active END`,
      [
        code,
        String(c.name ?? code),
        c.state_province ? String(c.state_province) : null,
        Number(c.center_lat ?? 44.83),
        Number(c.center_lng ?? -93.298),
        Number(c.radius_miles ?? CBC_CIRCLE_RADIUS_MILES),
        Boolean(c.is_active),
        // A backup made before compiler fields were dropped still carries them; they are ignored.
        // An address the app would refuse to save would block Refresh from Audubon.
        c.results_email && isPlainEmail(String(c.results_email)) ? String(c.results_email).trim() : null,
        c.count_date ? String(c.count_date) : null,
        c.audubon_url ? String(c.audubon_url) : null,
        ...restoredEffortShare(c),
      ]
    );
    await deleteRosterRows(tx, code);
    await tx.query('DELETE FROM public.area_results WHERE circle_code = $1', [code]);
    await tx.query('DELETE FROM public.parties WHERE circle_code = $1', [code]);
    await tx.query('DELETE FROM public.count_years WHERE circle_code = $1', [code]);
  }
  return restored;
}

async function restoreCountYears(tx: Queryable, years: readonly BackupRow[]): Promise<void> {
  for (const y of years) {
    await tx.query(
      `INSERT INTO public.count_years (circle_code, year, count_date, is_current, compiler_notes)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (circle_code, year) DO UPDATE SET
          is_current = EXCLUDED.is_current,
          count_date = COALESCE(EXCLUDED.count_date, public.count_years.count_date)`,
      [
        String(y.circle_code),
        Number(y.year),
        y.count_date ? String(y.count_date) : null,
        Boolean(y.is_current),
        y.compiler_notes ? String(y.compiler_notes) : null,
      ]
    );
  }
}

async function restoreAreas(tx: Queryable, areas: readonly BackupRow[]): Promise<void> {
  for (const a of areas) {
    await tx.query(
      `INSERT INTO public.areas (
          circle_code, code, sort_order, cities, roads, notable_spots, active_restrictions, is_counted,
          requires_special_access, is_solo_reserved, walking_friendly, counter_note
       ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, COALESCE($8::BOOLEAN, TRUE),
          COALESCE($9::BOOLEAN, FALSE), COALESCE($10::BOOLEAN, FALSE), $11, $12
       )
       ON CONFLICT (circle_code, code) DO UPDATE SET
          cities = COALESCE(EXCLUDED.cities, public.areas.cities),
          roads = COALESCE(EXCLUDED.roads, public.areas.roads),
          notable_spots = COALESCE(EXCLUDED.notable_spots, public.areas.notable_spots),
          active_restrictions = COALESCE(EXCLUDED.active_restrictions, public.areas.active_restrictions),
          is_counted = COALESCE($8::BOOLEAN, public.areas.is_counted),
          requires_special_access = COALESCE($9::BOOLEAN, public.areas.requires_special_access),
          is_solo_reserved = COALESCE($10::BOOLEAN, public.areas.is_solo_reserved),
          walking_friendly = COALESCE(EXCLUDED.walking_friendly, public.areas.walking_friendly),
          counter_note = COALESCE(EXCLUDED.counter_note, public.areas.counter_note)`,
      // A flag missing from the file (an ETL backup) keeps the value already in the app.
      [
        String(a.circle_code),
        String(a.code),
        Number(a.sort_order ?? computeSortOrder(String(a.code))),
        a.cities ? String(a.cities) : null,
        a.roads ? String(a.roads) : null,
        a.notable_spots ? String(a.notable_spots) : null,
        a.active_restrictions ? String(a.active_restrictions) : null,
        optionalBoolean(a.is_counted),
        optionalBoolean(a.requires_special_access),
        optionalBoolean(a.is_solo_reserved),
        optionalBoolean(a.walking_friendly),
        a.counter_note ? String(a.counter_note) : null,
      ]
    );
  }

  // Second pass: a parent area can appear after its child in the backup.
  for (const a of areas) {
    if (!a.parent_area_code) continue;
    await tx.query(
      'UPDATE public.areas SET parent_area_code = $3 WHERE circle_code = $1 AND code = $2',
      [String(a.circle_code), String(a.code), String(a.parent_area_code)]
    );
  }
}

/** @returns a map from each person's id in the backup to their new id. */
async function restorePeople(tx: Queryable, people: readonly BackupRow[]): Promise<Map<number, number>> {
  const idMap = new Map<number, number>();
  for (const p of people) {
    // A repeated id would send the first person's emails to the second and leave the first out of the email check.
    if (idMap.has(Number(p.id))) throw new BackupFormatError('people');
    const res = await tx.query<{ id: number }>(
      `INSERT INTO public.people (
          circle_code, full_name, roster_status, experience_level, first_year_participated,
          prefers_hard_copy, mailing_address, phone, ebird_username, travel_preference
       ) VALUES ($1, $2, $3::public.roster_status, $4, $5, $6, $7, $8, $9, $10::public.travel_preference)
       RETURNING id`,
      [
        String(p.circle_code),
        String(p.full_name ?? 'Unknown'),
        String(p.roster_status ?? 'active'),
        p.experience_level ? String(p.experience_level) : null,
        p.first_year_participated ? Number(p.first_year_participated) : null,
        Boolean(p.prefers_hard_copy),
        p.mailing_address ? String(p.mailing_address) : null,
        p.phone ? String(p.phone) : null,
        p.ebird_username ? String(p.ebird_username) : null,
        p.travel_preference ? String(p.travel_preference) : null,
      ]
    );
    idMap.set(Number(p.id), res.rows[0].id);
  }
  return idMap;
}

async function restoreStatusHistory(
  tx: Queryable,
  history: readonly BackupRow[],
  idMap: ReadonlyMap<number, number>
): Promise<void> {
  for (const h of history) {
    const newPersonId = idMap.get(Number(h.person_id));
    if (!newPersonId) continue;
    await tx.query(
      `INSERT INTO public.person_status_history (circle_code, person_id, status, changed_on, reason, created_at)
       VALUES ($1, $2, $3::public.roster_status, $4::DATE, $5, COALESCE($6::TIMESTAMPTZ, NOW()))`,
      [
        String(h.circle_code),
        newPersonId,
        String(h.status),
        h.changed_on ? String(h.changed_on) : null,
        h.reason ? String(h.reason) : null,
        h.created_at ? String(h.created_at) : null,
      ]
    );
  }
}

async function restoreEmails(
  tx: Queryable,
  emails: readonly BackupRow[],
  idMap: ReadonlyMap<number, number>
): Promise<void> {
  for (const e of emails) {
    const newPersonId = idMap.get(Number(e.person_id));
    if (!newPersonId) continue;
    await tx.query(
      `INSERT INTO public.person_emails (
          circle_code, person_id, email, is_primary, is_group_email, is_group_email_chosen, on_current_list,
          in_audubon_list, is_bouncing, notes, google_group_joined_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::timestamptz)
       ON CONFLICT (circle_code, email) DO NOTHING`,
      [
        String(e.circle_code),
        newPersonId,
        String(e.email).toLowerCase(),
        Boolean(e.is_primary),
        Boolean(e.is_group_email),
        Boolean(e.is_group_email) && Boolean(e.is_group_email_chosen),
        // Older backups and the ETL name the current list after the Google Group it came from.
        Boolean(e.on_current_list ?? e.in_google_group),
        Boolean(e.in_audubon_list),
        Boolean(e.is_bouncing),
        e.notes ? String(e.notes) : null,
        e.google_group_joined_at ? String(e.google_group_joined_at) : null,
      ]
    );
  }
}

/** @returns the number inserted, and a map from each inserted participation's id in the backup to its new id. */
async function restoreParticipations(
  tx: Queryable,
  participations: readonly BackupRow[],
  idMap: ReadonlyMap<number, number>,
  hasOneAreaEach: boolean
): Promise<{ restored: number; participationIdMap: Map<number, number> }> {
  const participationIdMap = new Map<number, number>();
  const seenIds = new Set<number>();
  let restored = 0;
  for (const pt of participations) {
    // A repeated id would link companions to the wrong participation.
    if (pt.id != null) {
      if (seenIds.has(Number(pt.id))) throw new BackupFormatError('participations');
      seenIds.add(Number(pt.id));
    }
    const newPersonId = idMap.get(Number(pt.person_id));
    if (!newPersonId) continue;
    const inserted = await tx.query<{ id: number }>(
      `INSERT INTO public.participations (
          circle_code, count_year, person_id, rsvp_status, counter_type,
          is_new_participant, companions, results_submitted,
          preferred_area_codes, willing_to_switch, submission_method,
          results_submitted_at, form_submitted_at, raw_form_response,
          travel_preference, availability, available_from, available_to
       ) VALUES (
          $1, $2, $3, $4::public.rsvp_status, $5::public.counter_type, $6, $7, $8,
          $9::text[], $10, $11, $12::timestamptz, $13::timestamptz, $14::jsonb,
          $15::public.travel_preference, $16::public.availability, $17::TIME, $18::TIME
       )
       ON CONFLICT (circle_code, count_year, person_id) DO NOTHING
       RETURNING id`,
      [
        String(pt.circle_code),
        Number(pt.count_year),
        newPersonId,
        String(pt.rsvp_status ?? 'confirmed'),
        pt.counter_type ? String(pt.counter_type) : 'field',
        Boolean(pt.is_new_participant),
        pt.companions ? String(pt.companions) : null,
        Boolean(pt.results_submitted),
        Array.isArray(pt.preferred_area_codes) ? pt.preferred_area_codes.map(String) : null,
        typeof pt.willing_to_switch === 'boolean' ? pt.willing_to_switch : null,
        pt.submission_method ? String(pt.submission_method) : null,
        pt.results_submitted_at ? String(pt.results_submitted_at) : null,
        pt.form_submitted_at ? String(pt.form_submitted_at) : null,
        pt.raw_form_response == null ? null : JSON.stringify(pt.raw_form_response),
        pt.travel_preference ? String(pt.travel_preference) : null,
        pt.availability ? String(pt.availability) : null,
        pt.available_from ? String(pt.available_from) : null,
        pt.available_to ? String(pt.available_to) : null,
      ]
    );
    const newId = inserted.rows[0]?.id;
    if (!newId) continue;
    restored += 1;
    if (pt.id != null) participationIdMap.set(Number(pt.id), newId);
    // Backups from before a season could hold several areas carry the one area on the participation.
    if (hasOneAreaEach && pt.assigned_area_code) {
      await restoreArea(tx, newId, String(pt.assigned_area_code), Boolean(pt.is_area_leader));
    }
  }
  return { restored, participationIdMap };
}

async function restoreArea(tx: Queryable, participationId: number, areaCode: string, isLeader: boolean): Promise<void> {
  await tx.query(
    `INSERT INTO public.participation_areas (circle_code, count_year, participation_id, area_code, is_area_leader)
     SELECT circle_code, count_year, id, $2, $3 FROM public.participations WHERE id = $1
     ON CONFLICT DO NOTHING`,
    [participationId, areaCode, isLeader]
  );
}

async function restoreParticipationAreas(
  tx: Queryable,
  participationAreas: readonly BackupRow[],
  participationIdMap: ReadonlyMap<number, number>
): Promise<void> {
  for (const pa of participationAreas) {
    const participationId = participationIdMap.get(Number(pa.participation_id));
    if (!participationId) continue;
    await restoreArea(tx, participationId, String(pa.area_code), Boolean(pa.is_area_leader));
  }
}

async function restoreCompanions(
  tx: Queryable,
  companions: readonly BackupRow[],
  participationIdMap: ReadonlyMap<number, number>
): Promise<void> {
  for (const c of companions) {
    const first = participationIdMap.get(Number(c.participation_id));
    const second = participationIdMap.get(Number(c.companion_participation_id));
    if (!first || !second) continue;
    // New ids can come out in the other order, and the table keeps the lower id first.
    await tx.query(
      `INSERT INTO public.participation_companions (circle_code, count_year, participation_id, companion_participation_id)
       SELECT circle_code, count_year, LEAST($1::BIGINT, $2::BIGINT), GREATEST($1::BIGINT, $2::BIGINT)
       FROM public.participations WHERE id = $1
       ON CONFLICT DO NOTHING`,
      [first, second]
    );
  }
}

async function restoreNotes(
  tx: Queryable,
  notes: readonly BackupRow[],
  idMap: ReadonlyMap<number, number>
): Promise<void> {
  for (const n of notes) {
    const newPersonId = n.person_id ? (idMap.get(Number(n.person_id)) ?? null) : null;
    await tx.query(
      `INSERT INTO public.notes (
          circle_code, person_id, area_code, count_year, category, body, is_pinned, author
       ) VALUES ($1, $2, $3, $4, $5::public.note_category, $6, $7, $8::public.note_author)`,
      [
        String(n.circle_code),
        newPersonId,
        n.area_code ? String(n.area_code) : null,
        n.count_year ? Number(n.count_year) : null,
        String(n.category ?? 'general'),
        String(n.body ?? ''),
        Boolean(n.is_pinned),
        String(n.author ?? 'compiler'),
      ]
    );
  }
}

async function restoreParties(tx: Queryable, parties: readonly BackupRow[]): Promise<void> {
  for (const p of parties) {
    await tx.query(
      `INSERT INTO public.parties (
          circle_code, count_year, party_id, area_code, start_time, stop_time, participants,
          car_hours, foot_hours, feeder_hours, car_miles, foot_miles, route_geojson
       ) VALUES ($1, $2, $3, $4, $5::timestamptz, $6::timestamptz, $7, $8, $9, $10, $11, $12, $13::jsonb)
       ON CONFLICT (circle_code, count_year, party_id) DO NOTHING`,
      [
        String(p.circle_code),
        Number(p.count_year),
        String(p.party_id),
        String(p.area_code),
        String(p.start_time),
        String(p.stop_time),
        Number(p.participants),
        Number(p.car_hours),
        Number(p.foot_hours),
        Number(p.feeder_hours),
        Number(p.car_miles),
        Number(p.foot_miles),
        p.route_geojson == null ? null : JSON.stringify(p.route_geojson),
      ]
    );
  }
}

async function restoreBoundaries(tx: Queryable, boundaries: readonly BackupRow[]): Promise<void> {
  for (const b of boundaries) {
    await tx.query(
      `INSERT INTO public.circle_boundaries (circle_code, area_code, sort_order, label, geometry_geojson)
       VALUES ($1, $2, $3, $4, $5::jsonb)
       ON CONFLICT (circle_code, area_code) DO UPDATE SET
          label = EXCLUDED.label,
          geometry_geojson = EXCLUDED.geometry_geojson`,
      [
        String(b.circle_code),
        String(b.area_code),
        Number(b.sort_order ?? computeSortOrder(String(b.area_code))),
        b.label ? String(b.label) : null,
        JSON.stringify(b.geometry_geojson),
      ]
    );
  }
}

export async function importJsonBackup(db: DbClient, jsonText: string): Promise<{ people: number; participations: number; circles: number }> {
  const data = parseBackup(jsonText);
  const areas = data.areas ?? [];

  return db.transaction(async (tx) => {
    const circles = await restoreCircles(tx, data.saved_circles ?? []);
    await restoreCountYears(tx, data.count_years ?? []);
    await restoreAreas(tx, areas);
    await restoreAreaResults(tx, data.area_results, areas);
    await restoreParties(tx, data.parties ?? []);
    const idMap = await restorePeople(tx, data.people ?? []);
    await restoreEmails(tx, data.person_emails ?? [], idMap);
    const restoredPersonIds = [...idMap.values()];
    await assertPeopleHaveEmail(tx, restoredPersonIds);
    await backfillPrimaryEmails(tx, restoredPersonIds);
    await restoreStatusHistory(tx, data.person_status_history ?? [], idMap);
    await recordStartingStatus(tx, restoredPersonIds);
    const participationAreas = data.participation_areas;
    const { restored: participations, participationIdMap } = await restoreParticipations(
      tx,
      data.participations ?? [],
      idMap,
      participationAreas === undefined
    );
    await restoreParticipationAreas(tx, participationAreas ?? [], participationIdMap);
    await restoreCompanions(tx, data.participation_companions ?? [], participationIdMap);
    await restoreNotes(tx, data.notes ?? [], idMap);
    await restoreBoundaries(tx, data.circle_boundaries ?? []);
    return { people: idMap.size, participations, circles };
  });
}

import type { AssignmentRow, PossibleOutreachRow } from '../db/pgliteDb.ts';

/** @returns counters per area, keyed by the upper-cased area code */
export function countCountersByArea(assignments: readonly Pick<AssignmentRow, 'area'>[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const row of assignments) {
    if (!row.area) continue;
    const key = row.area.toUpperCase();
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

/** @returns how many people the rows cover; a person with several areas has a row for each */
export function countPeople(assignments: readonly Pick<AssignmentRow, 'person_id'>[]): number {
  return new Set(assignments.map((row) => row.person_id)).size;
}

/** @returns each participation's areas this season */
export function areasByParticipation(
  assignments: readonly Pick<AssignmentRow, 'participation_id' | 'area'>[]
): Map<number, string[]> {
  const areas = new Map<number, string[]>();
  for (const row of assignments) {
    if (!row.area) continue;
    areas.set(row.participation_id, [...(areas.get(row.participation_id) ?? []), row.area]);
  }
  return areas;
}

export function emailsOf(rows: readonly { email: string | null }[]): string[] {
  return rows.map((row) => row.email).filter((email): email is string => Boolean(email));
}

export function emailsNotOnList(outreach: readonly Pick<PossibleOutreachRow, 'reason' | 'email'>[]): string[] {
  return emailsOf(outreach.filter((row) => row.reason === 'not_on_list'));
}

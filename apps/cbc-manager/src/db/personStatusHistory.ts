import type { Queryable } from './queryable.ts';

/** Gives each of `personIds` with no status history one row holding their current status, date unknown. */
export async function recordStartingStatus(tx: Queryable, personIds: readonly number[]): Promise<void> {
  await tx.query(
    `INSERT INTO public.person_status_history (circle_code, person_id, status)
     SELECT p.circle_code, p.id, p.roster_status FROM public.people AS p
     WHERE p.id = ANY($1::BIGINT[])
       AND NOT EXISTS (SELECT 1 FROM public.person_status_history AS h WHERE h.person_id = p.id)`,
    [personIds]
  );
}

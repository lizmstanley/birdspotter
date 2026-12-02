import { PeopleWithoutEmailError } from './errors.ts';
import type { Queryable } from './queryable.ts';

/** Marks a person's only `on_current_list` email as their Google Group email, when they have no group email yet. */
export async function backfillGroupEmails(tx: Queryable, personIds: readonly number[]): Promise<void> {
  await tx.query(
    `UPDATE public.person_emails
     SET is_group_email = TRUE
     WHERE on_current_list
       AND person_id IN (
           SELECT person_id FROM public.person_emails
           WHERE person_id = ANY($1::BIGINT[])
           GROUP BY person_id
           HAVING COUNT(*) FILTER (WHERE on_current_list) = 1
              AND NOT BOOL_OR(is_group_email)
       )`,
    [personIds]
  );
}

/** Marks the lowest-id email primary for each person who has emails but no primary. */
export async function backfillPrimaryEmails(tx: Queryable, personIds: readonly number[]): Promise<void> {
  await tx.query(
    `UPDATE public.person_emails
     SET is_primary = TRUE
     WHERE id IN (
         SELECT MIN(id) FROM public.person_emails
         WHERE person_id = ANY($1::BIGINT[])
         GROUP BY person_id
         HAVING NOT BOOL_OR(is_primary)
     )`,
    [personIds]
  );
}

/** @throws PeopleWithoutEmailError naming each of `personIds` who has no email */
export async function assertPeopleHaveEmail(tx: Queryable, personIds: readonly number[]): Promise<void> {
  const res = await tx.query<{ full_name: string }>(
    `SELECT full_name FROM public.people AS p
     WHERE p.id = ANY($1::BIGINT[])
       AND NOT EXISTS (SELECT 1 FROM public.person_emails AS e WHERE e.person_id = p.id)
     ORDER BY full_name, id`,
    [personIds]
  );
  if (res.rows.length > 0) throw new PeopleWithoutEmailError(res.rows.map((row) => row.full_name));
}

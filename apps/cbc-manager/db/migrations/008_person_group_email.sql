-- The email a person uses on the circle's Google Group. on_current_list stays the roster import fact.
ALTER TABLE public.person_emails ADD COLUMN is_group_email BOOLEAN NOT NULL DEFAULT FALSE;

CREATE UNIQUE INDEX uq_person_group_email
    ON public.person_emails (person_id)
    WHERE is_group_email = TRUE;

UPDATE public.person_emails
SET is_group_email = TRUE
WHERE on_current_list
  AND person_id IN (
      SELECT person_id FROM public.person_emails
      GROUP BY person_id
      HAVING COUNT(*) FILTER (WHERE on_current_list) = 1
  );

UPDATE public.person_emails
SET is_primary = TRUE
WHERE id IN (
    SELECT MIN(id) FROM public.person_emails
    GROUP BY person_id
    HAVING NOT BOOL_OR(is_primary)
);

-- TRUE when the compiler marked the Google Group email. A current-list import moves only a mark it set itself.
-- Every mark before this migration came from list data, so all start FALSE.
ALTER TABLE public.person_emails
    ADD COLUMN is_group_email_chosen BOOLEAN NOT NULL DEFAULT FALSE,
    ADD CONSTRAINT person_emails_chosen_only_when_group CHECK (is_group_email OR NOT is_group_email_chosen);

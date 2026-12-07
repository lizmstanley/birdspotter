-- How CBC Scout counters send their effort. It goes into area links.
-- The form address stays when another choice is picked, so switching back keeps it.
ALTER TABLE public.saved_circles
    ADD COLUMN effort_share TEXT NOT NULL DEFAULT 'email'
        CHECK (effort_share IN ('email', 'form', 'none')),
    ADD COLUMN effort_form_url TEXT
        CHECK (effort_form_url LIKE 'https://%'),
    ADD CONSTRAINT saved_circles_effort_form_url_set
        CHECK (effort_share <> 'form' OR effort_form_url IS NOT NULL);

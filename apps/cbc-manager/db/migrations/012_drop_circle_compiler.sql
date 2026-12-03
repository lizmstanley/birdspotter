-- Audubon's circle leaders are shown live from the circles worker and never stored.
ALTER TABLE public.saved_circles
    DROP COLUMN compiler_name,
    DROP COLUMN compiler_email;

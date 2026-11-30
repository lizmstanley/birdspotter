-- Where counters email their totals. NULL means the compiler email. It goes into area links.
ALTER TABLE public.saved_circles ADD COLUMN results_email TEXT;

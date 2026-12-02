CREATE TYPE public.travel_preference AS ENUM ('drive', 'walk', 'either');

CREATE TYPE public.availability AS ENUM ('full_day', 'partial');

CREATE TYPE public.note_author AS ENUM ('counter', 'compiler');

-- participations.travel_preference overrides the person's usual value for one season when set.
ALTER TABLE public.people
    ADD COLUMN ebird_username extensions.citext CHECK (btrim(ebird_username::TEXT) <> ''),
    ADD COLUMN travel_preference public.travel_preference,
    ADD CONSTRAINT uq_people_ebird_username UNIQUE (circle_code, ebird_username),
    ADD CONSTRAINT uq_people_circle_id UNIQUE (circle_code, id);

ALTER TABLE public.participations
    ADD COLUMN travel_preference public.travel_preference,
    ADD COLUMN availability public.availability,
    ADD COLUMN available_from TIME,
    ADD COLUMN available_to TIME,
    ADD CONSTRAINT participations_window_only_when_partial CHECK (
        availability IS NOT DISTINCT FROM 'partial' OR (available_from IS NULL AND available_to IS NULL)
    ),
    ADD CONSTRAINT participations_window_order CHECK (available_to > available_from),
    ADD CONSTRAINT uq_participations_season_id UNIQUE (circle_code, count_year, id);

ALTER TABLE public.notes ADD COLUMN author public.note_author NOT NULL DEFAULT 'compiler';

-- people.roster_status stays the current status. changed_on is NULL when the date is not known.
CREATE TABLE public.person_status_history (
    id          BIGSERIAL PRIMARY KEY,
    circle_code TEXT NOT NULL,
    person_id   BIGINT NOT NULL,
    status      public.roster_status NOT NULL,
    changed_on  DATE,
    reason      TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    FOREIGN KEY (circle_code, person_id) REFERENCES public.people(circle_code, id) ON DELETE CASCADE
);

CREATE INDEX idx_person_status_history_person_id ON public.person_status_history (person_id);

INSERT INTO public.person_status_history (circle_code, person_id, status)
SELECT circle_code, id, roster_status FROM public.people;

-- Each pair is stored once, lower id first, so the link reads the same from both people.
-- The shared circle_code and count_year keep both participations in one season.
CREATE TABLE public.participation_companions (
    circle_code                TEXT NOT NULL,
    count_year                 SMALLINT NOT NULL,
    participation_id           BIGINT NOT NULL,
    companion_participation_id BIGINT NOT NULL,
    PRIMARY KEY (participation_id, companion_participation_id),
    CHECK (participation_id < companion_participation_id),
    FOREIGN KEY (circle_code, count_year, participation_id)
        REFERENCES public.participations(circle_code, count_year, id) ON DELETE CASCADE,
    FOREIGN KEY (circle_code, count_year, companion_participation_id)
        REFERENCES public.participations(circle_code, count_year, id) ON DELETE CASCADE
);

CREATE INDEX idx_participation_companions_companion
    ON public.participation_companions (companion_participation_id);

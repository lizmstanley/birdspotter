-- These views read the columns dropped below. views.sql creates them again after the migrations run.
DROP VIEW IF EXISTS public.v_current_assignments;
DROP VIEW IF EXISTS public.v_open_areas;

-- One row per area a person covers in a season. Deleting an area removes it from each season it was in.
CREATE TABLE public.participation_areas (
    circle_code      TEXT NOT NULL,
    count_year       SMALLINT NOT NULL,
    participation_id BIGINT NOT NULL,
    area_code        TEXT NOT NULL,
    is_area_leader   BOOLEAN NOT NULL DEFAULT FALSE,
    PRIMARY KEY (participation_id, area_code),
    FOREIGN KEY (circle_code, count_year, participation_id)
        REFERENCES public.participations(circle_code, count_year, id) ON DELETE CASCADE,
    FOREIGN KEY (circle_code, area_code)
        REFERENCES public.areas(circle_code, code) ON DELETE CASCADE
);

CREATE INDEX idx_participation_areas_area ON public.participation_areas (circle_code, area_code, count_year);

INSERT INTO public.participation_areas (circle_code, count_year, participation_id, area_code, is_area_leader)
SELECT circle_code, count_year, id, assigned_area_code, is_area_leader
FROM public.participations
WHERE assigned_area_code IS NOT NULL;

ALTER TABLE public.participations
    DROP COLUMN assigned_area_code,
    DROP COLUMN is_area_leader;

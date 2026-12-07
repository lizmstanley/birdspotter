import { CBC_CIRCLE_RADIUS_MILES } from '../services/cbcCircle.ts';
import { countDateInSeason } from '../services/countDay.ts';
import { isEffortFormUrl } from '../services/effortShare.ts';
import { isPlainEmail } from '../services/plainEmail.ts';
import {
  CircleEffortFormUrlMissingError,
  CircleEffortFormUrlNotHttpsError,
  CircleNotFoundError,
  CountDateOutsideSeasonError,
  CircleResultsEmailNotPlainError,
} from './errors.ts';
import { currentSeasonOf } from './seasons.ts';
import type { CircleInfoInput, CircleInput, SavedCircle } from './types.ts';
import type { DbClient } from './queryable.ts';

export async function getSavedCircles(db: DbClient): Promise<SavedCircle[]> {
  const res = await db.query<SavedCircle>(
    `SELECT sc.code, sc.name, sc.state_province, sc.center_lat, sc.center_lng, sc.radius_miles,
            sc.is_favorite, sc.is_active, sc.results_email, sc.effort_share, sc.effort_form_url, sc.count_date,
            sc.audubon_url, cy.year AS current_year
     FROM public.saved_circles sc
     LEFT JOIN public.count_years cy ON cy.circle_code = sc.code AND cy.is_current
     ORDER BY sc.is_active DESC, sc.name ASC`
  );
  return res.rows;
}

export async function upsertFavoriteCircle(db: DbClient, circle: CircleInput): Promise<void> {
  const code = circle.code.trim().toUpperCase();

  await db.transaction(async (tx) => {
    const season = await currentSeasonOf(tx, code);
    if (circle.setActive) {
      await tx.query('UPDATE public.saved_circles SET is_active = FALSE WHERE is_active = TRUE');
    }
    await tx.query(
      `INSERT INTO public.saved_circles (
          code, name, state_province, center_lat, center_lng, radius_miles, is_favorite, is_active,
          count_date, audubon_url
       )
       VALUES ($1, $2, $3, $4, $5, $6, TRUE, $7, $8, $9)
       ON CONFLICT (code) DO UPDATE SET
          name = EXCLUDED.name,
          state_province = COALESCE(EXCLUDED.state_province, public.saved_circles.state_province),
          center_lat = EXCLUDED.center_lat,
          center_lng = EXCLUDED.center_lng,
          count_date = COALESCE(EXCLUDED.count_date, public.saved_circles.count_date),
          audubon_url = COALESCE(EXCLUDED.audubon_url, public.saved_circles.audubon_url),
          is_favorite = TRUE,
          is_active = CASE WHEN $7 THEN TRUE ELSE public.saved_circles.is_active END`,
      [
        code,
        circle.name.trim(),
        circle.state_province ?? null,
        circle.center_lat,
        circle.center_lng,
        circle.radius_miles ?? CBC_CIRCLE_RADIUS_MILES,
        Boolean(circle.setActive),
        // A date from a past season on the Audubon page is not this season's count day.
        countDateInSeason(circle.count_date, season),
        circle.audubon_url ?? null,
      ]
    );

    // Ensure the circle has an active count_year row so views work immediately
    await tx.query(
      `INSERT INTO public.count_years (circle_code, year, is_current)
       SELECT $1, $2, TRUE
       WHERE NOT EXISTS (
         SELECT 1 FROM public.count_years WHERE circle_code = $1 AND is_current = TRUE
       )
       ON CONFLICT (circle_code, year) DO NOTHING`,
      [code, season]
    );
  });
}

export async function setActiveCircle(db: DbClient, code: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.query('UPDATE public.saved_circles SET is_active = FALSE WHERE is_active = TRUE');
    const res = await tx.query('UPDATE public.saved_circles SET is_active = TRUE WHERE code = $1 RETURNING code', [code]);
    if (res.rows.length === 0) throw new CircleNotFoundError(code);
  });
}

export async function removeFavoriteCircle(db: DbClient, code: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.query('DELETE FROM public.saved_circles WHERE code = $1', [code]);
    const active = await tx.query<{ code: string }>(
      'SELECT code FROM public.saved_circles WHERE is_active = TRUE LIMIT 1'
    );
    if (active.rows.length === 0) {
      await tx.query(
        `UPDATE public.saved_circles
         SET is_active = TRUE
         WHERE code = (SELECT code FROM public.saved_circles ORDER BY name ASC LIMIT 1)`
      );
    }
  });
}

export async function renameCircle(db: DbClient, code: string, newName: string): Promise<void> {
  const trimmed = newName.trim();
  if (!trimmed) return;
  await db.query(
    'UPDATE public.saved_circles SET name = $1 WHERE code = $2',
    [trimmed, code]
  );
}

/**
 * @throws CountDateOutsideSeasonError when the count date is not a real day in the season's window
 * @throws CircleResultsEmailNotPlainError when the results email is not one plain address, since area links carry only those
 * @throws CircleEffortFormUrlNotHttpsError when the choice is the form and its address is not https, since area links carry only those
 * @throws CircleEffortFormUrlMissingError when the choice is the form and no address is given
 */
export async function updateCircleInfo(
  db: DbClient,
  code: string,
  info: CircleInfoInput
): Promise<void> {
  await db.transaction(async (tx) => {
    const season = await currentSeasonOf(tx, code);
    const typedDate = info.count_date?.trim() || null;
    const countDate = countDateInSeason(typedDate, season);
    if (typedDate && !countDate) throw new CountDateOutsideSeasonError(code, typedDate, season);
    const resultsEmail = info.results_email?.trim() || null;
    if (resultsEmail && !isPlainEmail(resultsEmail)) throw new CircleResultsEmailNotPlainError(code, resultsEmail);
    const effortShare = info.effort_share ?? 'email';
    const typedUrl = info.effort_form_url?.trim() || null;
    if (effortShare === 'form' && !typedUrl) throw new CircleEffortFormUrlMissingError(code);
    if (effortShare === 'form' && typedUrl && !isEffortFormUrl(typedUrl)) {
      throw new CircleEffortFormUrlNotHttpsError(code, typedUrl);
    }
    // The address field is hidden for the other choices, so an address it would refuse is dropped, not refused.
    const formUrl = typedUrl && isEffortFormUrl(typedUrl) ? typedUrl : null;

    await tx.query(
      `UPDATE public.saved_circles
       SET results_email = $1,
           effort_share = $2,
           effort_form_url = $3,
           count_date = $4,
           audubon_url = $5
       WHERE code = $6`,
      [
        resultsEmail,
        effortShare,
        formUrl,
        countDate,
        info.audubon_url?.trim() || null,
        code,
      ]
    );
  });
}

import {
  AvailabilityTimeNotValidError,
  AvailabilityWindowOrderError,
  CompanionNotInSeasonError,
  ParticipationNotFoundError,
} from './errors.ts';
import type { DbClient, Queryable } from './queryable.ts';
import type { CompanionChoice, SeasonDetailsInput } from './types.ts';

const TIME_OF_DAY = /^([01]\d|2[0-3]):[0-5]\d$/;

/** @returns whether the text is a 24-hour `HH:MM` time */
export function isTimeOfDay(text: string): boolean {
  return TIME_OF_DAY.test(text);
}

/** @returns false when both ends are known and the window ends at or before its start */
export function isWindowInOrder(from: string | null, to: string | null): boolean {
  // Zero-padded 24-hour times sort as text in time order.
  return from === null || to === null || to > from;
}

interface TimeWindow {
  readonly from: string | null;
  readonly to: string | null;
}

/** @throws AvailabilityTimeNotValidError, AvailabilityWindowOrderError */
function partialDayWindow(participationId: number, details: SeasonDetailsInput): TimeWindow {
  if (details.availability !== 'partial') return { from: null, to: null };
  const { available_from: from, available_to: to } = details;
  for (const time of [from, to]) {
    if (time !== null && !isTimeOfDay(time)) throw new AvailabilityTimeNotValidError(participationId, time);
  }
  if (!isWindowInOrder(from, to)) throw new AvailabilityWindowOrderError(participationId);
  return { from, to };
}

/** @returns the other people with a record in the participation's season, by name */
export async function getCompanionChoices(db: Queryable, participationId: number): Promise<CompanionChoice[]> {
  const res = await db.query<CompanionChoice>(
    `SELECT other.id AS participation_id, pe.full_name
     FROM public.participations me
     JOIN public.participations other
       ON other.circle_code = me.circle_code AND other.count_year = me.count_year AND other.id <> me.id
     JOIN public.people pe ON pe.id = other.person_id
     WHERE me.id = $1
     ORDER BY pe.full_name, other.id`,
    [participationId]
  );
  return res.rows;
}

/** @throws CompanionNotInSeasonError */
async function replaceCompanionLinks(
  tx: Queryable,
  participationId: number,
  companionIds: readonly number[]
): Promise<void> {
  const found = await tx.query<{ id: number }>(
    `SELECT other.id
     FROM public.participations me
     JOIN public.participations other
       ON other.circle_code = me.circle_code AND other.count_year = me.count_year AND other.id <> me.id
     WHERE me.id = $1 AND other.id = ANY($2::BIGINT[])`,
    [participationId, companionIds]
  );
  const foundIds = new Set(found.rows.map((row) => Number(row.id)));
  const outside = companionIds.find((id) => !foundIds.has(id));
  if (outside !== undefined) throw new CompanionNotInSeasonError(participationId, outside);

  await tx.query(
    'DELETE FROM public.participation_companions WHERE participation_id = $1 OR companion_participation_id = $1',
    [participationId]
  );
  await tx.query(
    `INSERT INTO public.participation_companions (circle_code, count_year, participation_id, companion_participation_id)
     SELECT me.circle_code, me.count_year, LEAST(me.id, other.id), GREATEST(me.id, other.id)
     FROM public.participations me
     CROSS JOIN UNNEST($2::BIGINT[]) AS other(id)
     WHERE me.id = $1`,
    [participationId, companionIds]
  );
}

/**
 * Sets one person's season: availability, travel choice, and the people counting with them.
 * Only a partial day keeps a time window.
 * @throws AvailabilityTimeNotValidError, AvailabilityWindowOrderError, ParticipationNotFoundError, CompanionNotInSeasonError
 */
export async function updateSeasonDetails(
  db: DbClient,
  participationId: number,
  details: SeasonDetailsInput
): Promise<void> {
  const window = partialDayWindow(participationId, details);
  const companionIds = [...new Set(details.companion_participation_ids)];
  await db.transaction(async (tx) => {
    const updated = await tx.query(
      `UPDATE public.participations
       SET availability = $2::public.availability, available_from = $3::TIME, available_to = $4::TIME,
           travel_preference = $5::public.travel_preference
       WHERE id = $1
       RETURNING id`,
      [participationId, details.availability, window.from, window.to, details.travel_preference]
    );
    if (updated.rows.length === 0) throw new ParticipationNotFoundError(participationId);
    await replaceCompanionLinks(tx, participationId, companionIds);
  });
}

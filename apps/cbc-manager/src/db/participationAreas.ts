import { StaleAreaAssignmentError } from './errors.ts';
import type { DbClient, Queryable } from './queryable.ts';

/**
 * Adds `areaCode` to the participation's areas, marked led when the person led that area in an earlier season.
 * An area the participation already has keeps its leader mark.
 */
export async function addParticipationArea(tx: Queryable, participationId: number, areaCode: string): Promise<void> {
  await tx.query(
    `INSERT INTO public.participation_areas (circle_code, count_year, participation_id, area_code, is_area_leader)
     SELECT p.circle_code, p.count_year, p.id, $2::TEXT,
            EXISTS (
              SELECT 1 FROM public.participation_areas led
              JOIN public.participations past ON past.id = led.participation_id
              WHERE past.person_id = p.person_id
                AND led.circle_code = p.circle_code
                AND led.area_code = $2::TEXT
                AND led.count_year < p.count_year
                AND led.is_area_leader
            )
     FROM public.participations p
     WHERE p.id = $1
     ON CONFLICT (participation_id, area_code) DO NOTHING`,
    [participationId, areaCode]
  );
}

/**
 * Replaces `fromAreaCode` with `toAreaCode` and leaves the participation's other areas alone. Null on either side adds or removes only.
 * @throws StaleAreaAssignmentError when the participation no longer has `fromAreaCode`
 */
export async function reassignArea(
  db: DbClient,
  participationId: number,
  fromAreaCode: string | null,
  toAreaCode: string | null
): Promise<void> {
  if (fromAreaCode === toAreaCode) return;
  await db.transaction(async (tx) => {
    if (fromAreaCode) {
      const removed = await tx.query(
        'DELETE FROM public.participation_areas WHERE participation_id = $1 AND area_code = $2 RETURNING area_code',
        [participationId, fromAreaCode]
      );
      // A second change from a screen that had not reloaded yet would add an area instead of replacing one.
      if (removed.rows.length === 0) throw new StaleAreaAssignmentError(participationId, fromAreaCode);
    }
    if (toAreaCode) await addParticipationArea(tx, participationId, toAreaCode);
  });
}

export async function setAreaLeader(
  db: DbClient,
  participationId: number,
  areaCode: string,
  isLeader: boolean
): Promise<void> {
  await db.query(
    'UPDATE public.participation_areas SET is_area_leader = $3 WHERE participation_id = $1 AND area_code = $2',
    [participationId, areaCode, isLeader]
  );
}

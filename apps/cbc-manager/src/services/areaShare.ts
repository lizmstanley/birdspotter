import type { AreaBoundaryRow, AssignmentRow, SavedCircle } from '../db/types.ts';
import { toAreaOutlineGeometry, type AreaLeader, type AreaLinkData } from './areaLink.ts';
import { isEffortFormUrl, type EffortShare } from './effortShare.ts';
import { isOuterCircleName } from './kmlParser.ts';
import { isPlainEmail } from './plainEmail.ts';

function isSameArea(code: string | null, areaCode: string): boolean {
  return (code ?? '').toUpperCase() === areaCode.toUpperCase();
}

function presentText(value: string | null): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function toLeader(row: AssignmentRow): AreaLeader {
  const phone = presentText(row.phone);
  const email = presentText(row.email);
  return { name: row.full_name.trim(), ...(phone ? { phone } : {}), ...(email ? { email } : {}) };
}

/** @returns the results email, trimmed; undefined when unset or not a plain address */
export function circleResultsEmail(circle: Pick<SavedCircle, 'results_email'>): string | undefined {
  const email = presentText(circle.results_email);
  return email && isPlainEmail(email) ? email : undefined;
}

/** @returns undefined for email, the default, which links leave out; a form address the link would refuse reads as email */
export function circleEffortShare(circle: Pick<SavedCircle, 'effort_share' | 'effort_form_url'>): EffortShare | undefined {
  if (circle.effort_share === 'none') return { kind: 'none' };
  const url = circle.effort_form_url;
  return circle.effort_share === 'form' && url && isEffortFormUrl(url) ? { kind: 'form', url } : undefined;
}

/** @returns the link data for the area, or null when the area has no outline a link can carry */
export function buildAreaLinkData(
  circle: SavedCircle,
  boundaries: readonly AreaBoundaryRow[],
  assignments: readonly AssignmentRow[],
  areaCode: string,
  counterNote: string | null
): AreaLinkData | null {
  const boundary = boundaries.find(
    (b) => isSameArea(b.code, areaCode) && !isOuterCircleName(`${b.code} ${b.label ?? ''}`)
  );
  const outline = boundary ? toAreaOutlineGeometry(boundary.boundary_geojson) : null;
  if (!boundary || !outline) return null;
  const areaLabel = presentText(boundary.label);
  const note = presentText(counterNote);
  const resultsEmail = circleResultsEmail(circle);
  const effortShare = circleEffortShare(circle);
  return {
    circleCode: circle.code,
    circleName: circle.name,
    circleCenter: [circle.center_lng, circle.center_lat],
    areaCode: boundary.code,
    ...(areaLabel ? { areaLabel } : {}),
    outline,
    leaders: assignments.filter((row) => row.is_area_leader && isSameArea(row.area, areaCode)).map(toLeader),
    ...(note ? { note } : {}),
    ...(resultsEmail ? { resultsEmail } : {}),
    ...(effortShare ? { effortShare } : {}),
  };
}

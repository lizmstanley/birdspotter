import type { AreaBoundaryRow, AssignmentRow, SavedCircle } from '../db/types.ts';
import { toAreaOutlineGeometry, type AreaLeader, type AreaLinkData } from './areaLink.ts';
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

/**
 * @returns the results email when set, else the compiler email, trimmed; undefined when that one is not a plain
 * address, such as a compiler email from Audubon that lists two people
 */
export function circleResultsEmail(circle: Pick<SavedCircle, 'results_email' | 'compiler_email'>): string | undefined {
  const email = presentText(circle.results_email) ?? presentText(circle.compiler_email);
  return email && isPlainEmail(email) ? email : undefined;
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
  };
}

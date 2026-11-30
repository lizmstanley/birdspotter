/** A spot on the map's screen, in CSS pixels from the map's top left. */
export interface ScreenPoint {
  readonly x: number;
  readonly y: number;
}

/** Half the crosshair's width in `birdspotter.css`, so the center counts as on a point the crosshair covers. */
export const ON_POINT_TOLERANCE_PX = 12;

/** @returns whether the map's center sits on the point the lists use; false when there is no such point */
export function isCenterOnPoint(center: ScreenPoint, point: ScreenPoint | null): boolean {
  if (!point) return false;
  return Math.hypot(center.x - point.x, center.y - point.y) <= ON_POINT_TOLERANCE_PX;
}

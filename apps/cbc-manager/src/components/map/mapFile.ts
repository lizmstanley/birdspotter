import { isoDay } from '../../services/countDay.ts';
import { isOuterCircleBoundary } from './mapText.ts';
import type { AreaBoundaryItem } from './types.ts';

export interface MapCircle {
  readonly lat: number;
  readonly lng: number;
  readonly radiusMiles: number;
}

/** The circle, areas, and places on a map, without its eBird layers */
export interface MapShapes {
  readonly title: string;
  readonly circle: MapCircle | null;
  readonly areas: readonly AreaBoundaryItem[];
  /** Imported points, each with a Point geometry */
  readonly places: readonly AreaBoundaryItem[];
}

/** @returns the areas, less an imported outline of the whole circle when the circle itself is exported */
export function areasBesideCircle({ circle, areas }: MapShapes): readonly AreaBoundaryItem[] {
  return circle ? areas.filter((a) => !isOuterCircleBoundary(a.code, a.label)) : areas;
}

/** Saves the text as `<circle code>-map-<today>.<extension>`. */
export function downloadMapFile(circleCode: string, extension: string, mimeType: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: mimeType }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${circleCode.replace(/[^A-Za-z0-9_-]+/g, '-')}-map-${isoDay(new Date())}.${extension}`;
  link.click();
  URL.revokeObjectURL(url);
}

import { fetchAudubonAreas } from './audubonSectors.ts';
import { describeError } from './describeError.ts';
import type { ParsedAreaBoundary } from './kmlParser.ts';

export type AudubonAreasResult =
  | { readonly status: 'found'; readonly areas: readonly ParsedAreaBoundary[] }
  | { readonly status: 'none' }
  | { readonly status: 'failed'; readonly error: unknown };

export interface CircleAddedNotice {
  readonly message: string;
  readonly isProblem: boolean;
}

/** @returns the circle's Audubon areas, or why there are none; a failed fetch is a result, so the circle can still be added */
export async function loadAudubonAreas(code: string): Promise<AudubonAreasResult> {
  try {
    const areas = await fetchAudubonAreas(code);
    return areas.length > 0 ? { status: 'found', areas } : { status: 'none' };
  } catch (error) {
    return { status: 'failed', error };
  }
}

/**
 * @param savedAreas how many areas the add saved
 * @param audubonAreas what the Audubon area fetch gave, when the circle came from Audubon's list
 */
export function circleAddedNotice(
  code: string,
  name: string,
  savedAreas: number,
  audubonAreas: AudubonAreasResult | undefined
): CircleAddedNotice {
  const added = `Added ${code} (${name}) to My Circles`;
  switch (audubonAreas?.status) {
    case undefined:
      return { message: `${added}.`, isProblem: false };
    case 'found':
      return { message: `${added} with ${areaCount(savedAreas)} from Audubon.`, isProblem: false };
    case 'none':
      return { message: `${added}. Audubon has no area outlines for ${code}, so it has no areas yet.`, isProblem: false };
    case 'failed':
      return {
        message:
          `${added} with no areas. Its Audubon areas did not load: ${describeError(audubonAreas.error)} ` +
          'To load them later, delete the circle and add it again, or import a KML, KMZ, or GeoJSON file on the map.',
        isProblem: true,
      };
    default: {
      const unhandled: never = audubonAreas;
      return unhandled;
    }
  }
}

function areaCount(count: number): string {
  return count === 1 ? '1 area' : `${count} areas`;
}

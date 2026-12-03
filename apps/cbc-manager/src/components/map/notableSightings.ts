import type { EbirdObservation } from '@birdspotter/birding-core/ebird.ts';

export interface SightingGroups {
  readonly notable: readonly EbirdObservation[];
  readonly recent: readonly EbirdObservation[];
}

/**
 * @param recent eBird's recent sightings, one report per species
 * @param notable eBird's notable reports, any number per species
 * @returns each notable species' newest report, and the recent sightings of every species with no notable report
 */
export function groupNotableSightings(
  recent: readonly EbirdObservation[],
  notable: readonly EbirdObservation[]
): SightingGroups {
  const newest = new Map<string, EbirdObservation>();
  for (const report of notable) {
    const kept = newest.get(report.speciesCode);
    // eBird's obsDt, `YYYY-MM-DD HH:mm` or `YYYY-MM-DD`, sorts in time order as text.
    if (!kept || report.obsDt > kept.obsDt) newest.set(report.speciesCode, report);
  }
  return {
    notable: [...newest.values()],
    recent: recent.filter((s) => !newest.has(s.speciesCode)),
  };
}

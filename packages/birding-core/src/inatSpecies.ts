import type { InatSighting } from './inaturalist.ts';
import {
  onlySpecies,
  sortReports,
  sortSightings,
  type LngLat,
  type NearbyRow,
  type RegionTest,
  type SightingOrder,
  type SpeciesChoice,
} from './nearby.ts';

interface NamedReport {
  readonly speciesCode: string;
  readonly sciName: string;
}

/** An iNaturalist sighting with the code the species picker knows its species by. */
export interface InatRowItem extends InatSighting {
  /** The eBird species code when an eBird report names the same species, else a code of its own. */
  readonly speciesCode: string;
}

/** Case and any third name dropped, so "Junco hyemalis hyemalis" and "Junco hyemalis" meet. */
function nameKey(sciName: string): string {
  return sciName.split(' ').slice(0, 2).join(' ').toLowerCase();
}

/** @returns each eBird species code by scientific name, the first report's code when two reports share a species */
export function ebirdCodesByName(reports: readonly NamedReport[]): ReadonlyMap<string, string> {
  const codes = new Map<string, string>();
  for (const report of reports) {
    const key = nameKey(report.sciName);
    if (!codes.has(key)) codes.set(key, report.speciesCode);
  }
  return codes;
}

/**
 * @param codes from `ebirdCodesByName`
 * @returns the sightings with the eBird species code of the same scientific name, or `inat:` and the name
 */
export function withSpeciesCodes(
  sightings: readonly InatSighting[],
  codes: ReadonlyMap<string, string>
): InatRowItem[] {
  return sightings.map((sighting) => ({
    ...sighting,
    speciesCode: codes.get(nameKey(sighting.sciName)) ?? `inat:${nameKey(sighting.sciName)}`,
  }));
}

/** @returns the choices, plus each iNaturalist species no choice holds, by common name */
export function withInatChoices(choices: readonly SpeciesChoice[], items: readonly InatRowItem[]): SpeciesChoice[] {
  const known = new Set(choices.map((choice) => choice.speciesCode));
  const added: SpeciesChoice[] = [];
  for (const { speciesCode, comName } of items) {
    if (known.has(speciesCode)) continue;
    known.add(speciesCode);
    added.push({ speciesCode, comName });
  }
  return [...choices, ...added].sort((a, b) => a.comName.localeCompare(b.comName));
}

/** @returns one sighting per species, its latest, in the order given */
export function latestOfEachSpecies(sightings: readonly InatSighting[]): InatSighting[] {
  const latest = new Map<string, InatSighting>();
  for (const sighting of sightings) {
    const key = nameKey(sighting.sciName);
    const kept = latest.get(key);
    if (!kept || sighting.obsDt > kept.obsDt) latest.set(key, sighting);
  }
  return [...latest.values()];
}

/**
 * @param pickedCode the picked species' code, or null for every species
 * @returns the rows for the iNaturalist list, in the region first, each group in the order picked
 */
export function inatRows(
  items: readonly InatRowItem[],
  origin: LngLat | null,
  isInRegion: RegionTest | null,
  order: SightingOrder,
  pickedCode: string | null
): readonly NearbyRow<InatRowItem>[] {
  const regular = sortReports(items, origin, isInRegion);
  return sortSightings(onlySpecies({ notable: [], regular }, pickedCode), order).regular;
}

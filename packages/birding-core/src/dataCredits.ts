import { BASEMAP_SITE_URL, OPENSTREETMAP_COPYRIGHT_URL } from './basemap.ts';
import { EBIRD_SITE_URL } from './ebird.ts';
import { INATURALIST_SITE_URL } from './inaturalist.ts';
import { NOMINATIM_SITE_URL } from './placeSearch.ts';

/** Text, or a run of text that links to the source's site. */
export type CreditPart = string | { readonly text: string; readonly url: string };

/** One data source's credit, as its terms ask for it. */
export interface DataCredit {
  /** Unique within an app's list. */
  readonly source: string;
  readonly parts: readonly CreditPart[];
}

export const EBIRD_CREDIT: DataCredit = {
  source: 'ebird',
  parts: ['Data from ', { text: 'eBird.org', url: EBIRD_SITE_URL }, '.'],
};

export const INATURALIST_CREDIT: DataCredit = {
  source: 'inaturalist',
  parts: [
    'Observations from ',
    { text: 'iNaturalist', url: INATURALIST_SITE_URL },
    ', shared by their observers under the license each one shows.',
  ],
};

export const MAP_CREDIT: DataCredit = {
  source: 'map',
  parts: [
    'Map data © ',
    { text: 'OpenStreetMap contributors', url: OPENSTREETMAP_COPYRIGHT_URL },
    ', map tiles from ',
    { text: 'OpenFreeMap', url: BASEMAP_SITE_URL },
    '.',
  ],
};

export const PLACE_SEARCH_CREDIT: DataCredit = {
  source: 'place-search',
  parts: ['Place search by ', { text: 'OpenStreetMap Nominatim', url: NOMINATIM_SITE_URL }, '.'],
};

/** @returns the credit as people read it, links as their text */
export function creditText(credit: DataCredit): string {
  return credit.parts.map((part) => (typeof part === 'string' ? part : part.text)).join('');
}

/** @returns each site the credit links to, in order */
export function creditUrls(credit: DataCredit): readonly string[] {
  return credit.parts.flatMap((part) => (typeof part === 'string' ? [] : [part.url]));
}

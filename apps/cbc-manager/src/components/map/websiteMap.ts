import type * as MapLibre from 'maplibre-gl';
import managerManifest from '../../../package.json' with { type: 'json' };
import { BASEMAP_STYLE_URL } from '@birdspotter/birding-core/basemap.ts';
import {
  EBIRD_SITE_URL,
  buildCirclePolygon,
  type EbirdHotspot,
  type EbirdObservation,
} from '@birdspotter/birding-core/ebird.ts';
import { INATURALIST_CREDIT } from '@birdspotter/birding-core/dataCredits.ts';
import {
  INATURALIST_SITE_URL,
  inatCreditText,
  inatObservationUrl,
  type InatSighting,
} from '@birdspotter/birding-core/inaturalist.ts';
import { CIRCLE_MANAGER_URL } from '../../services/shareApp.ts';
import { computeGeometryCenter, type GeoJsonGeometry } from '../../services/kmlParser.ts';
import { buildAreaFeatures } from './areaFeatures.ts';
import { areaDisplayName, escapeHtml } from './mapText.ts';
import type { AreaBoundaryItem } from './types.ts';

/** At the manager's `maplibre-gl` pin, so the map on a website draws as the app's does. */
const MAPLIBRE_CDN_URL = `https://cdn.jsdelivr.net/npm/maplibre-gl@${managerManifest.dependencies['maplibre-gl']}/dist`;

/** The eBird data loaded on the manager's map, written into the website map as it is now. */
export interface WebsiteMapEbird {
  readonly hotspots: readonly EbirdHotspot[];
  readonly sightings: readonly EbirdObservation[];
  readonly notableSightings: readonly EbirdObservation[];
  /** When the oldest of the lists came from eBird, in epoch milliseconds */
  readonly fetchedAt: number;
}

/** The iNaturalist sightings loaded on the manager's map, written into the website map as they are now. */
export interface WebsiteMapInat {
  readonly sightings: readonly InatSighting[];
  /** When iNaturalist sent them, in epoch milliseconds */
  readonly fetchedAt: number;
}

export interface WebsiteMapInput {
  readonly circleCode: string;
  readonly circleName: string;
  readonly circle: { readonly lat: number; readonly lng: number; readonly radiusMiles: number };
  /** Area outlines only; place points stay off the website map */
  readonly areas: readonly AreaBoundaryItem[];
  readonly notCountedAreaCodes: readonly string[];
  /** Null for an areas-only map */
  readonly ebird: WebsiteMapEbird | null;
  /** Null when no iNaturalist sightings were loaded */
  readonly inat: WebsiteMapInat | null;
}

interface Feature<P> {
  readonly type: 'Feature';
  readonly properties: P;
  readonly geometry: GeoJsonGeometry;
}

interface FeatureCollection<P> {
  readonly type: 'FeatureCollection';
  readonly features: readonly Feature<P>[];
}

interface AreaStyle {
  readonly fillColor: string;
  readonly strokeColor: string;
  readonly fillOpacity: number;
  readonly lineWidth: number;
}

export interface WebsiteMapHotspot {
  readonly locId: string;
  readonly locName: string;
  readonly numSpeciesAllTime: number | null;
}

export interface WebsiteMapSighting {
  readonly comName: string;
  readonly howMany: number | null;
  /** The day seen, as YYYY-MM-DD */
  readonly date: string;
  readonly subId: string;
  readonly isNotable: boolean;
}

/** Every sighting reported at one eBird location, notable ones first */
export interface WebsiteMapLocation {
  readonly locId: string;
  readonly locName: string;
  readonly isNotable: boolean;
  readonly sightings: readonly WebsiteMapSighting[];
}

export interface WebsiteMapInatSighting {
  readonly id: number;
  readonly comName: string;
  /** The day seen, as YYYY-MM-DD */
  readonly date: string;
  /** The observer and the license, as the sighting must be credited */
  readonly credit: string;
  readonly url: string;
}

export interface WebsiteMapEbirdLayers {
  readonly hotspots: FeatureCollection<WebsiteMapHotspot>;
  readonly locations: FeatureCollection<WebsiteMapLocation>;
}

/** What the page script reads: plain JSON, written into the page. */
export interface WebsiteMapConfig {
  readonly styleUrl: string;
  readonly ebirdSiteUrl: string;
  readonly inatSiteUrl: string;
  readonly bounds: readonly [number, number, number, number];
  readonly circle: FeatureCollection<Record<string, never>>;
  readonly areas: FeatureCollection<AreaStyle>;
  readonly labels: FeatureCollection<{ readonly text: string }>;
  /** Null when no eBird point was loaded */
  readonly ebird: WebsiteMapEbirdLayers | null;
  /** Null when no iNaturalist sighting the website map may show was loaded */
  readonly inat: FeatureCollection<WebsiteMapInatSighting> | null;
}

/** @returns the file name the download saves, the same each time so a new copy replaces the old one on the site */
export function websiteMapFileName(circleCode: string): string {
  return `${circleCode.toLowerCase().replace(/[^a-z0-9_-]+/g, '-')}-website-map.html`;
}

function asOfText(source: string, fetchedAt: number): string {
  const when = new Date(fetchedAt).toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  });
  return `${source} data as of ${when}`;
}

/** @returns the note under the map, such as "eBird data as of Dec 16, 2026, 9:05 AM CST", in this computer's time zone */
export function ebirdAsOfText(fetchedAt: number): string {
  return asOfText('eBird', fetchedAt);
}

/** @returns the note under the map, such as "iNaturalist data as of Dec 16, 2026, 9:05 AM CST" */
export function inatAsOfText(fetchedAt: number): string {
  return asOfText('iNaturalist', fetchedAt);
}

/**
 * An observation marked all rights reserved stays off the website map: its observer has not licensed it for reuse
 * on another site.
 */
export function isLicensedForWebsite(sighting: Pick<InatSighting, 'licenseCode'>): boolean {
  return sighting.licenseCode !== null;
}

function boundsOf(ring: readonly (readonly number[])[]): readonly [number, number, number, number] {
  const lngs = ring.map(([lng]) => lng);
  const lats = ring.map(([, lat]) => lat);
  return [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)];
}

function pointFeature<P>(lng: number, lat: number, properties: P): Feature<P> {
  return { type: 'Feature', properties, geometry: { type: 'Point', coordinates: [lng, lat] } };
}

function areaFeatures(input: WebsiteMapInput): FeatureCollection<AreaStyle> {
  const features = buildAreaFeatures(input.areas, input.notCountedAreaCodes).map(({ properties: p, geometry }) => ({
    type: 'Feature' as const,
    properties: { fillColor: p.fillColor, strokeColor: p.strokeColor, fillOpacity: p.fillOpacity, lineWidth: p.lineWidth },
    geometry,
  }));
  return { type: 'FeatureCollection', features };
}

function labelFeatures(input: WebsiteMapInput): FeatureCollection<{ readonly text: string }> {
  const features = buildAreaFeatures(input.areas, input.notCountedAreaCodes).flatMap(({ properties: p, geometry }) => {
    const center = p.isOuter ? null : computeGeometryCenter(geometry);
    if (!center) return [];
    return [pointFeature(center[0], center[1], { text: areaDisplayName(p.code) })];
  });
  return { type: 'FeatureCollection', features };
}

function hotspotFeatures(hotspots: readonly EbirdHotspot[]): FeatureCollection<WebsiteMapHotspot> {
  const features = hotspots.map((h) =>
    pointFeature(h.lng, h.lat, { locId: h.locId, locName: h.locName, numSpeciesAllTime: h.numSpeciesAllTime ?? null })
  );
  return { type: 'FeatureCollection', features };
}

function sightingOf(o: EbirdObservation, isNotable: boolean): WebsiteMapSighting {
  return { comName: o.comName, howMany: o.howMany ?? null, date: o.obsDt.slice(0, 10), subId: o.subId, isNotable };
}

function locationFeatures(ebird: WebsiteMapEbird): FeatureCollection<WebsiteMapLocation> {
  const reports = [
    ...ebird.notableSightings.map((o) => ({ o, isNotable: true })),
    ...ebird.sightings.map((o) => ({ o, isNotable: false })),
  ];
  const byLocId = new Map<string, (typeof reports)[number][]>();
  for (const report of reports) {
    const group = byLocId.get(report.o.locId);
    if (group) group.push(report);
    else byLocId.set(report.o.locId, [report]);
  }
  const features = [...byLocId.values()].map((group) => {
    const [{ o: first }] = group;
    const sightings = group
      .map(({ o, isNotable }) => sightingOf(o, isNotable))
      .sort((a, b) => Number(b.isNotable) - Number(a.isNotable) || a.comName.localeCompare(b.comName));
    const isNotable = sightings.some((s) => s.isNotable);
    return pointFeature(first.lng, first.lat, { locId: first.locId, locName: first.locName, isNotable, sightings });
  });
  return { type: 'FeatureCollection', features };
}

function ebirdLayers(ebird: WebsiteMapEbird | null): WebsiteMapEbirdLayers | null {
  if (!ebird) return null;
  const hotspots = hotspotFeatures(ebird.hotspots);
  const locations = locationFeatures(ebird);
  if (hotspots.features.length === 0 && locations.features.length === 0) return null;
  return { hotspots, locations };
}

function inatFeatures(inat: WebsiteMapInat | null): FeatureCollection<WebsiteMapInatSighting> | null {
  const features = (inat?.sightings ?? []).filter(isLicensedForWebsite).map((s) =>
    pointFeature(s.lng, s.lat, {
      id: s.id,
      comName: s.comName,
      date: s.obsDt.slice(0, 10),
      credit: inatCreditText(s),
      url: inatObservationUrl(s.id),
    })
  );
  return features.length === 0 ? null : { type: 'FeatureCollection', features };
}

export function buildWebsiteMapConfig(input: WebsiteMapInput): WebsiteMapConfig {
  const outline = buildCirclePolygon(input.circle.lng, input.circle.lat, input.circle.radiusMiles);
  return {
    styleUrl: BASEMAP_STYLE_URL,
    ebirdSiteUrl: EBIRD_SITE_URL,
    inatSiteUrl: INATURALIST_SITE_URL,
    bounds: boundsOf(outline.geometry.coordinates[0]),
    circle: { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: outline.geometry }] },
    areas: areaFeatures(input),
    labels: labelFeatures(input),
    ebird: ebirdLayers(input.ebird),
    inat: inatFeatures(input.inat),
  };
}

// Written into a <script>: `<` as an escape, so no name can end the script element.
function scriptJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

function linkHtml(url: string, text: string): string {
  return `<a href="${url}" target="_blank" rel="noopener">${escapeHtml(text)}</a>`;
}

function ebirdCreditHtml(fetchedAt: number): string {
  return `${escapeHtml(ebirdAsOfText(fetchedAt))}. Data from ${linkHtml(EBIRD_SITE_URL, 'eBird.org')}.`;
}

function inatCreditHtml(fetchedAt: number): string {
  const credit = INATURALIST_CREDIT.parts
    .map((part) => (typeof part === 'string' ? escapeHtml(part) : linkHtml(part.url, part.text)))
    .join('');
  return `${escapeHtml(inatAsOfText(fetchedAt))}. ${credit}`;
}

function creditHtml(creditId: string, config: WebsiteMapConfig, input: WebsiteMapInput): string {
  const lines = [
    `Map made with ${linkHtml(CIRCLE_MANAGER_URL, 'CBC Circle Manager')}.`,
    config.ebird && input.ebird ? ebirdCreditHtml(input.ebird.fetchedAt) : null,
    config.inat && input.inat ? inatCreditHtml(input.inat.fetchedAt) : null,
  ].filter((line) => line !== null);
  return `<p id="${creditId}">${lines.join(' ')}</p>\n`;
}

/** @returns one HTML document that draws the circle, its areas, and the eBird and iNaturalist points loaded when it was made */
export function buildWebsiteMapHtml(input: WebsiteMapInput): string {
  const config = buildWebsiteMapConfig(input);
  const mapId = `cbc-map-${input.circleCode.toLowerCase().replace(/[^a-z0-9_-]+/g, '-')}`;
  const creditId = `${mapId}-credit`;
  const title = `${input.circleCode} ${input.circleName} count circle`;
  const credit = creditHtml(creditId, config, input);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<link rel="stylesheet" href="${MAPLIBRE_CDN_URL}/maplibre-gl.css">
<style>
#${mapId} { width: 100%; height: min(80vh, 600px); min-height: 320px; }
#${mapId} .cbc-map-popup { max-height: 240px; overflow-y: auto; }
#${mapId} .cbc-map-popup p, #${mapId} .cbc-map-popup ul { margin: 4px 0; padding-left: 0; list-style: none; }
#${mapId} .cbc-map-popup .is-notable { font-weight: bold; }
#${creditId} { margin: 4px 0 0; font-size: 0.85em; }
</style>
</head>
<body>
<div id="${mapId}" role="region" aria-label="${escapeHtml(title)} map"></div>
${credit}<script type="module">
import * as maplibregl from '${MAPLIBRE_CDN_URL}/maplibre-gl.mjs';
(${runWebsiteMap.toString()})(maplibregl, document.getElementById('${mapId}'), ${scriptJson(config)});
</script>
</body>
</html>
`;
}

/**
 * The page script. The document carries this function's source text, so it uses nothing from outside
 * its own body but its arguments and the browser's globals.
 */
export function runWebsiteMap(maplibregl: typeof MapLibre, container: HTMLElement, config: WebsiteMapConfig): void {
  const doc = container.ownerDocument;
  const COLORS = { hotspots: '#059669', sightings: '#d97706', notable: '#dc2626', inat: '#7c3aed' };
  const LAYERS = { hotspots: 'cbc-ebird-hotspots', sightings: 'cbc-ebird-sightings', inat: 'cbc-inat-sightings' };
  const STROKE = { 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2 };

  function element(tag: string, text?: string): HTMLElement {
    const node = doc.createElement(tag);
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function link(href: string, text: string): HTMLElement {
    const anchor = element('a', text);
    anchor.setAttribute('href', href);
    anchor.setAttribute('target', '_blank');
    anchor.setAttribute('rel', 'noopener');
    return anchor;
  }
  function ebirdUrl(path: string, id: string): string {
    return `${config.ebirdSiteUrl}/${path}/${encodeURIComponent(id)}`;
  }
  function popupContent(title: HTMLElement, body: readonly HTMLElement[], credit?: HTMLElement): HTMLElement {
    const content = element('div');
    content.className = 'cbc-map-popup';
    const ebirdCredit = element('p', 'Data from ');
    ebirdCredit.append(link(config.ebirdSiteUrl, 'eBird.org'));
    content.append(title, ...body, credit ?? ebirdCredit);
    return content;
  }
  // Observations uploaded together often share one point, so the popup lists every one under the click.
  function inatPopup(sightings: readonly WebsiteMapInatSighting[]): HTMLElement {
    const list = element('ul');
    for (const s of sightings) {
      const item = element('li');
      item.append(link(s.url, s.comName), element('span', `: ${s.date}, ${s.credit}`));
      list.append(item);
    }
    const credit = element('p', 'Observations from ');
    credit.append(link(config.inatSiteUrl, 'iNaturalist'));
    return popupContent(element('strong', 'iNaturalist sightings'), [list], credit);
  }
  function hotspotTitle(h: WebsiteMapHotspot): HTMLElement {
    const title = element('strong');
    title.append(link(ebirdUrl('hotspot', h.locId), h.locName));
    return title;
  }
  function hotspotLines(h: WebsiteMapHotspot): HTMLElement[] {
    const species = h.numSpeciesAllTime === null ? [] : [element('p', `All-time species: ${h.numSpeciesAllTime}`)];
    return [element('p', 'eBird hotspot'), ...species];
  }
  function hotspotPopup(h: WebsiteMapHotspot): HTMLElement {
    return popupContent(hotspotTitle(h), hotspotLines(h));
  }
  // A sighting at a hotspot sits on the hotspot's point, above it, so its popup carries the hotspot too.
  function sightingsPopup(location: WebsiteMapLocation, hotspot: WebsiteMapHotspot | undefined): HTMLElement {
    const list = element('ul');
    for (const s of location.sightings) {
      const item = element('li', `${s.isNotable ? 'Notable: ' : ''}${s.comName}: ${s.howMany ?? 'present'}, ${s.date} `);
      if (s.isNotable) item.className = 'is-notable';
      item.append(link(ebirdUrl('checklist', s.subId), 'checklist'));
      list.append(item);
    }
    if (!hotspot) return popupContent(element('strong', location.locName), [list]);
    return popupContent(hotspotTitle(hotspot), [...hotspotLines(hotspot), list]);
  }

  // A layer's properties come back flat from MapLibre, so each popup reads its point's full properties by ID.
  const hotspots = new Map((config.ebird?.hotspots.features ?? []).map((f) => [f.properties.locId, f.properties]));
  const locations = new Map((config.ebird?.locations.features ?? []).map((f) => [f.properties.locId, f.properties]));
  const inatSightings = new Map((config.inat?.features ?? []).map((f) => [f.properties.id, f.properties]));

  function ebirdPopup(layerId: string, locId: unknown): HTMLElement | undefined {
    if (typeof locId !== 'string') return undefined;
    const location = layerId === LAYERS.sightings ? locations.get(locId) : undefined;
    const hotspot = hotspots.get(locId);
    return location ? sightingsPopup(location, hotspot) : hotspot && hotspotPopup(hotspot);
  }
  function popupFor(features: readonly MapLibre.MapGeoJSONFeature[]): HTMLElement | undefined {
    const [top] = features;
    if (!top) return undefined;
    if (top.layer.id !== LAYERS.inat) return ebirdPopup(top.layer.id, top.properties.locId);
    const ids = new Set(features.filter((f) => f.layer.id === LAYERS.inat).map((f) => Number(f.properties.id)));
    const sightings = [...ids].flatMap((id) => inatSightings.get(id) ?? []);
    return sightings.length === 0 ? undefined : inatPopup(sightings);
  }

  function addEbirdLayers(map: MapLibre.Map, ebird: WebsiteMapEbirdLayers): void {
    const attribution = `<a href="${config.ebirdSiteUrl}" target="_blank" rel="noopener">eBird</a>`;
    map.addSource(LAYERS.hotspots, { type: 'geojson', attribution, data: ebird.hotspots as never });
    map.addSource(LAYERS.sightings, { type: 'geojson', attribution, data: ebird.locations as never });
    map.addLayer({
      id: LAYERS.hotspots,
      type: 'circle',
      source: LAYERS.hotspots,
      paint: { 'circle-color': COLORS.hotspots, 'circle-radius': 6, ...STROKE },
    });
    map.addLayer({
      id: LAYERS.sightings,
      type: 'circle',
      source: LAYERS.sightings,
      layout: { 'circle-sort-key': ['case', ['get', 'isNotable'], 1, 0] },
      paint: {
        'circle-color': ['case', ['get', 'isNotable'], COLORS.notable, COLORS.sightings],
        'circle-radius': ['case', ['get', 'isNotable'], 8, 6],
        ...STROKE,
      },
    });
  }

  function addInatLayer(map: MapLibre.Map, inat: NonNullable<WebsiteMapConfig['inat']>): void {
    const attribution = `<a href="${config.inatSiteUrl}" target="_blank" rel="noopener">iNaturalist</a>`;
    map.addSource(LAYERS.inat, { type: 'geojson', attribution, data: inat as never });
    map.addLayer({
      id: LAYERS.inat,
      type: 'circle',
      source: LAYERS.inat,
      paint: { 'circle-color': COLORS.inat, 'circle-radius': 6, ...STROKE },
    });
  }

  // One handler for every point layer, so a click where two overlap opens one popup, the topmost.
  function addPopups(map: MapLibre.Map, layers: readonly string[]): void {
    if (layers.length === 0) return;
    map.on('click', (event) => {
      const content = popupFor(map.queryRenderedFeatures(event.point, { layers: [...layers] }));
      if (!content) return;
      new maplibregl.Popup({ maxWidth: '20rem' }).setLngLat(event.lngLat).setDOMContent(content).addTo(map);
    });
    for (const id of layers) {
      map.on('mouseenter', id, () => (map.getCanvas().style.cursor = 'pointer'));
      map.on('mouseleave', id, () => (map.getCanvas().style.cursor = ''));
    }
  }

  function addAreaLayers(map: MapLibre.Map): void {
    map.addSource('cbc-circle', { type: 'geojson', data: config.circle as never });
    map.addSource('cbc-areas', { type: 'geojson', data: config.areas as never });
    map.addSource('cbc-area-labels', { type: 'geojson', data: config.labels as never });
    map.addLayer({
      id: 'cbc-areas-fill',
      type: 'fill',
      source: 'cbc-areas',
      paint: { 'fill-color': ['get', 'fillColor'], 'fill-opacity': ['get', 'fillOpacity'] },
    });
    map.addLayer({
      id: 'cbc-areas-line',
      type: 'line',
      source: 'cbc-areas',
      paint: { 'line-color': ['get', 'strokeColor'], 'line-width': ['get', 'lineWidth'] },
    });
    map.addLayer({
      id: 'cbc-circle-line',
      type: 'line',
      source: 'cbc-circle',
      paint: { 'line-color': '#1d4ed8', 'line-width': 3 },
    });
    map.addLayer({
      id: 'cbc-area-labels',
      type: 'symbol',
      source: 'cbc-area-labels',
      layout: { 'text-field': ['get', 'text'], 'text-font': ['Noto Sans Bold'], 'text-size': 14, 'text-allow-overlap': true },
      paint: { 'text-color': '#212121', 'text-halo-color': '#ffffff', 'text-halo-width': 2 },
    });
  }

  const map = new maplibregl.Map({
    container,
    style: config.styleUrl,
    bounds: [...config.bounds] as [number, number, number, number],
    fitBoundsOptions: { padding: 20 },
    cooperativeGestures: true,
  });
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }));
  let hasStyle = false;
  map.once('style.load', () => (hasStyle = true));
  // MapLibre never retries a failed style, so an empty one lets `load` fire and the outlines draw.
  map.on('error', () => {
    if (!hasStyle) map.setStyle({ version: 8, sources: {}, layers: [] });
  });
  map.once('load', () => {
    addAreaLayers(map);
    if (config.ebird) addEbirdLayers(map, config.ebird);
    if (config.inat) addInatLayer(map, config.inat);
    // Topmost first: iNaturalist draws last, over the eBird points.
    const pointLayers = [
      ...(config.inat ? [LAYERS.inat] : []),
      ...(config.ebird ? [LAYERS.sightings, LAYERS.hotspots] : []),
    ];
    addPopups(map, pointLayers);
  });
}

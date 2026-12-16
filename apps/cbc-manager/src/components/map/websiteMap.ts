import type * as MapLibre from 'maplibre-gl';
import { BASEMAP_STYLE_URL } from '@birdspotter/birding-core/basemap.ts';
import { EBIRD_SITE_URL, buildCirclePolygon } from '@birdspotter/birding-core/ebird.ts';
import { computeGeometryCenter, type GeoJsonGeometry } from '../../services/kmlParser.ts';
import { buildAreaFeatures } from './areaFeatures.ts';
import { areaDisplayName, escapeHtml } from './mapText.ts';
import type { AreaBoundaryItem } from './types.ts';

/** Must equal the manager's `maplibre-gl` pin, so the map on a website draws as the app's does. */
export const WEBSITE_MAP_MAPLIBRE_VERSION = '6.20.0';
const MAPLIBRE_CDN_URL = `https://cdn.jsdelivr.net/npm/maplibre-gl@${WEBSITE_MAP_MAPLIBRE_VERSION}/dist`;
const EBIRD_DATA_URL_MAX_LENGTH = 2000;

export interface WebsiteMapInput {
  readonly circleCode: string;
  readonly circleName: string;
  readonly circle: { readonly lat: number; readonly lng: number; readonly radiusMiles: number };
  /** Area outlines only; place points stay off the website map */
  readonly areas: readonly AreaBoundaryItem[];
  readonly notCountedAreaCodes: readonly string[];
  /** The compiler's own eBird data address, or null for an areas-only map */
  readonly ebirdDataUrl: string | null;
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

/** What the page script reads: plain JSON, written into the page. */
export interface WebsiteMapConfig {
  readonly styleUrl: string;
  readonly ebirdSiteUrl: string;
  readonly bounds: readonly [number, number, number, number];
  readonly circle: FeatureCollection<Record<string, never>>;
  readonly areas: FeatureCollection<AreaStyle>;
  readonly labels: FeatureCollection<{ readonly text: string }>;
  readonly ebirdDataUrl: string | null;
}

/** @returns whether `text` can be the eBird data address: one `https` address, which a site on `https` may read */
export function isEbirdDataUrl(text: string): boolean {
  if (!text.startsWith('https://') || text.length > EBIRD_DATA_URL_MAX_LENGTH || /\s/.test(text)) return false;
  try {
    return new URL(text).protocol === 'https:';
  } catch {
    return false;
  }
}

/** @returns the file name the download saves, the same each time so a new copy replaces the old one on the site */
export function websiteMapFileName(circleCode: string): string {
  return `${circleCode.toLowerCase().replace(/[^a-z0-9_-]+/g, '-')}-website-map.html`;
}

function boundsOf(ring: readonly (readonly number[])[]): readonly [number, number, number, number] {
  const lngs = ring.map(([lng]) => lng);
  const lats = ring.map(([, lat]) => lat);
  return [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)];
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
    return [{ type: 'Feature' as const, properties: { text: areaDisplayName(p.code) }, geometry: { type: 'Point' as const, coordinates: center } }];
  });
  return { type: 'FeatureCollection', features };
}

/** @throws Error when `ebirdDataUrl` is set and is not one `https` address */
export function buildWebsiteMapConfig(input: WebsiteMapInput): WebsiteMapConfig {
  if (input.ebirdDataUrl !== null && !isEbirdDataUrl(input.ebirdDataUrl)) {
    throw new Error('websiteMap: the eBird data address must be one https address');
  }
  const outline = buildCirclePolygon(input.circle.lng, input.circle.lat, input.circle.radiusMiles);
  return {
    styleUrl: BASEMAP_STYLE_URL,
    ebirdSiteUrl: EBIRD_SITE_URL,
    bounds: boundsOf(outline.geometry.coordinates[0]),
    circle: { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: outline.geometry }] },
    areas: areaFeatures(input),
    labels: labelFeatures(input),
    ebirdDataUrl: input.ebirdDataUrl,
  };
}

// Written into a <script>: `<` as an escape, so no name can end the script element.
function scriptJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

/** @returns one HTML document that draws the circle and its areas, and the eBird points when an address is set */
export function buildWebsiteMapHtml(input: WebsiteMapInput): string {
  const config = buildWebsiteMapConfig(input);
  const mapId = `cbc-map-${input.circleCode.toLowerCase().replace(/[^a-z0-9_-]+/g, '-')}`;
  const title = `${input.circleCode} ${input.circleName} count circle`;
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
</style>
</head>
<body>
<div id="${mapId}" role="region" aria-label="${escapeHtml(title)} map"></div>
<script type="module">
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
  const FETCH_TIMEOUT_MS = 15_000;
  const COLORS = { hotspots: '#059669', sightings: '#d97706', notable: '#dc2626' };
  const LAYERS = { hotspots: 'cbc-ebird-hotspots', sightings: 'cbc-ebird-sightings' };
  const OBS_DATE = /^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/;

  interface Hotspot {
    readonly locId: string;
    readonly locName: string;
    readonly lat: number;
    readonly lng: number;
    readonly numSpeciesAllTime?: number;
  }
  interface Observation {
    readonly speciesCode: string;
    readonly comName: string;
    readonly locId: string;
    readonly locName: string;
    readonly obsDt: string;
    readonly howMany?: number;
    readonly lat: number;
    readonly lng: number;
    readonly subId: string;
  }
  interface EbirdData {
    readonly hotspots: readonly Hotspot[];
    readonly sightings: readonly Observation[];
    readonly notableSightings: readonly Observation[];
  }
  interface Location {
    readonly locName: string;
    readonly lat: number;
    readonly lng: number;
    readonly sightings: readonly (Observation & { readonly isNotable: boolean })[];
  }

  function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
  }
  function isPlace(value: Record<string, unknown>, keys: readonly string[]): boolean {
    return keys.every((key) => typeof value[key] === 'string') && Number.isFinite(value.lat) && Number.isFinite(value.lng);
  }
  function isHotspot(value: unknown): value is Hotspot {
    return (
      isRecord(value) &&
      isPlace(value, ['locId', 'locName']) &&
      (value.numSpeciesAllTime === undefined || Number.isFinite(value.numSpeciesAllTime))
    );
  }
  function isObservation(value: unknown): value is Observation {
    return (
      isRecord(value) &&
      isPlace(value, ['speciesCode', 'comName', 'locId', 'locName', 'obsDt', 'subId']) &&
      OBS_DATE.test(String(value.obsDt)) &&
      (value.howMany === undefined || Number.isFinite(value.howMany))
    );
  }
  function parseEbirdData(body: unknown): EbirdData | undefined {
    if (!isRecord(body)) return undefined;
    const { hotspots, sightings, notableSightings } = body;
    if (!Array.isArray(hotspots) || !hotspots.every(isHotspot)) return undefined;
    if (!Array.isArray(sightings) || !sightings.every(isObservation)) return undefined;
    if (!Array.isArray(notableSightings) || !notableSightings.every(isObservation)) return undefined;
    return { hotspots, sightings, notableSightings };
  }

  async function fetchEbirdData(url: string): Promise<EbirdData | undefined> {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = parseEbirdData(await response.json());
      if (!data) console.warn('Count circle map: the eBird data has an unexpected shape');
      return data;
    } catch (error) {
      console.warn('Count circle map: could not read the eBird data', error);
      return undefined;
    }
  }

  function byLocation(data: EbirdData): Map<string, Location> {
    const keyOf = (o: Observation) => `${o.subId}|${o.speciesCode}`;
    const notableKeys = new Set(data.notableSightings.map(keyOf));
    const seen = new Set<string>();
    const grouped = new Map<string, Location>();
    for (const o of [...data.notableSightings, ...data.sightings]) {
      if (seen.has(keyOf(o))) continue;
      seen.add(keyOf(o));
      const location = grouped.get(o.locId) ?? { locName: o.locName, lat: o.lat, lng: o.lng, sightings: [] };
      grouped.set(o.locId, { ...location, sightings: [...location.sightings, { ...o, isNotable: notableKeys.has(keyOf(o)) }] });
    }
    return grouped;
  }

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
  function popupContent(title: HTMLElement, body: readonly HTMLElement[]): HTMLElement {
    const content = element('div');
    content.className = 'cbc-map-popup';
    const credit = element('p', 'Data from ');
    credit.append(link(config.ebirdSiteUrl, 'eBird.org'));
    content.append(title, ...body, credit);
    return content;
  }
  function hotspotTitle(h: Hotspot): HTMLElement {
    const title = element('strong');
    title.append(link(ebirdUrl('hotspot', h.locId), h.locName));
    return title;
  }
  function hotspotLines(h: Hotspot): HTMLElement[] {
    const species = h.numSpeciesAllTime === undefined ? [] : [element('p', `All-time species: ${h.numSpeciesAllTime}`)];
    return [element('p', 'eBird hotspot'), ...species];
  }
  function hotspotPopup(h: Hotspot): HTMLElement {
    return popupContent(hotspotTitle(h), hotspotLines(h));
  }
  // A sighting at a hotspot sits on the hotspot's point, above it, so its popup carries the hotspot too.
  function sightingsPopup(location: Location, hotspot: Hotspot | undefined): HTMLElement {
    const list = element('ul');
    const sorted = [...location.sightings].sort(
      (a, b) => Number(b.isNotable) - Number(a.isNotable) || a.comName.localeCompare(b.comName)
    );
    for (const s of sorted) {
      const item = element('li', `${s.isNotable ? 'Notable: ' : ''}${s.comName}: ${s.howMany ?? 'present'}, ${s.obsDt.slice(0, 10)} `);
      if (s.isNotable) item.className = 'is-notable';
      item.append(link(ebirdUrl('checklist', s.subId), 'checklist'));
      list.append(item);
    }
    if (!hotspot) return popupContent(element('strong', location.locName), [list]);
    return popupContent(hotspotTitle(hotspot), [...hotspotLines(hotspot), list]);
  }

  function pointFeature(lng: number, lat: number, properties: Record<string, string | boolean>) {
    return { type: 'Feature' as const, properties, geometry: { type: 'Point' as const, coordinates: [lng, lat] } };
  }

  function addEbirdLayers(map: MapLibre.Map, data: EbirdData): void {
    const attribution = `<a href="${config.ebirdSiteUrl}" target="_blank" rel="noopener">eBird</a>`;
    const hotspots = new Map(data.hotspots.map((h) => [h.locId, h]));
    const locations = byLocation(data);
    map.addSource(LAYERS.hotspots, {
      type: 'geojson',
      attribution,
      data: { type: 'FeatureCollection', features: [...hotspots.values()].map((h) => pointFeature(h.lng, h.lat, { locId: h.locId })) },
    });
    map.addSource(LAYERS.sightings, {
      type: 'geojson',
      attribution,
      data: {
        type: 'FeatureCollection',
        features: [...locations].map(([locId, l]) =>
          pointFeature(l.lng, l.lat, { locId, isNotable: l.sightings.some((s) => s.isNotable) })
        ),
      },
    });
    const stroke = { 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2 };
    map.addLayer({
      id: LAYERS.hotspots,
      type: 'circle',
      source: LAYERS.hotspots,
      paint: { 'circle-color': COLORS.hotspots, 'circle-radius': 6, ...stroke },
    });
    map.addLayer({
      id: LAYERS.sightings,
      type: 'circle',
      source: LAYERS.sightings,
      layout: { 'circle-sort-key': ['case', ['get', 'isNotable'], 1, 0] },
      paint: {
        'circle-color': ['case', ['get', 'isNotable'], COLORS.notable, COLORS.sightings],
        'circle-radius': ['case', ['get', 'isNotable'], 8, 6],
        ...stroke,
      },
    });
    map.on('click', (event) => {
      const feature = map.queryRenderedFeatures(event.point, { layers: [LAYERS.sightings, LAYERS.hotspots] })[0];
      const locId: unknown = feature?.properties.locId;
      if (typeof locId !== 'string') return;
      const location = feature.layer.id === LAYERS.sightings ? locations.get(locId) : undefined;
      const hotspot = hotspots.get(locId);
      const content = location ? sightingsPopup(location, hotspot) : hotspot && hotspotPopup(hotspot);
      if (!content) return;
      new maplibregl.Popup({ maxWidth: '20rem' }).setLngLat(event.lngLat).setDOMContent(content).addTo(map);
    });
    for (const id of Object.values(LAYERS)) {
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
    const url = config.ebirdDataUrl;
    if (!url) return;
    void fetchEbirdData(url).then((data) => data && addEbirdLayers(map, data));
  });
}

import {
  EBIRD_SITE_URL,
  buildCirclePolygon,
  ebirdChecklistUrl,
  notableReportLabel,
  type EbirdHotspot,
  type EbirdObservation,
} from '@birdspotter/birding-core/ebird.ts';
import { isoDay } from '../../services/countDay.ts';
import type { GeoJsonGeometry } from '../../services/kmlParser.ts';
import { buildAreaFeatures } from './areaFeatures.ts';
import type { WithArea } from './EbirdTables.tsx';
import { areaDisplayName, areaLabel, escapeHtml } from './mapText.ts';
import type { AreaBoundaryItem } from './types.ts';

type Position = readonly number[];

export interface KmlCircle {
  readonly lat: number;
  readonly lng: number;
  readonly radiusMiles: number;
}

export interface MapKmlInput {
  readonly title: string;
  readonly circle: KmlCircle | null;
  readonly areas: readonly AreaBoundaryItem[];
  /** Imported points, each with a Point geometry */
  readonly places: readonly AreaBoundaryItem[];
  readonly notCountedAreaCodes: readonly string[];
  readonly hotspots: readonly WithArea<EbirdHotspot>[];
  readonly sightings: readonly WithArea<EbirdObservation>[];
  readonly notableSightings: readonly WithArea<EbirdObservation>[];
}

export type OnxKmlInput = Pick<MapKmlInput, 'title' | 'circle' | 'areas' | 'places' | 'notCountedAreaCodes'>;

const CIRCLE_STYLE_ID = 'circle';
const HOTSPOT_STYLE_ID = 'hotspot';
const SIGHTING_STYLE_ID = 'sighting';
const NOTABLE_STYLE_ID = 'notable';
const PLACE_STYLE_ID = 'place';
const CIRCLE_STYLE = `<Style id="${CIRCLE_STYLE_ID}"><LineStyle><color>${toKmlColor('#1d4ed8', 1)}</color><width>3</width></LineStyle><PolyStyle><fill>0</fill></PolyStyle></Style>`;
const PLACE_COLOR_STYLE = `<Style id="${PLACE_STYLE_ID}"><IconStyle><color>${toKmlColor('#0f766e', 1)}</color></IconStyle></Style>`;
const EBIRD_CREDIT_HTML = `<p>Data from <a href="${EBIRD_SITE_URL}">eBird.org</a></p>`;

/** @returns `#rrggbb` with an opacity as KML's `aabbggrr` */
export function toKmlColor(hex: string, opacity: number): string {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!match) throw new Error(`kmlExport: not a #rrggbb color: ${hex}`);
  const [, r, g, b] = match;
  const alpha = Math.round(Math.min(Math.max(opacity, 0), 1) * 255)
    .toString(16)
    .padStart(2, '0');
  return `${alpha}${b}${g}${r}`.toLowerCase();
}

function coordinatesText(positions: readonly Position[]): string {
  return positions.map(([lng, lat]) => `${lng},${lat}`).join(' ');
}

function polygonKml(rings: readonly (readonly Position[])[]): string {
  const [outer, ...holes] = rings;
  const inner = holes
    .map((ring) => `<innerBoundaryIs><LinearRing><coordinates>${coordinatesText(ring)}</coordinates></LinearRing></innerBoundaryIs>`)
    .join('');
  return `<Polygon><outerBoundaryIs><LinearRing><coordinates>${coordinatesText(outer)}</coordinates></LinearRing></outerBoundaryIs>${inner}</Polygon>`;
}

function geometryKml(geometry: GeoJsonGeometry): string {
  switch (geometry.type) {
    case 'Point':
      return `<Point><coordinates>${coordinatesText([geometry.coordinates as Position])}</coordinates></Point>`;
    case 'LineString':
      return `<LineString><coordinates>${coordinatesText(geometry.coordinates as Position[])}</coordinates></LineString>`;
    case 'Polygon':
      return polygonKml(geometry.coordinates as Position[][]);
    case 'MultiPolygon':
      return `<MultiGeometry>${(geometry.coordinates as Position[][][]).map(polygonKml).join('')}</MultiGeometry>`;
  }
}

function placemark(name: string, styleId: string, geometry: string, descriptionHtml?: string): string {
  const description = descriptionHtml ? `<description>${escapeHtml(descriptionHtml)}</description>` : '';
  return `<Placemark><name>${escapeHtml(name)}</name>${description}<styleUrl>#${styleId}</styleUrl>${geometry}</Placemark>`;
}

function pointKml(lng: number, lat: number): string {
  return `<Point><coordinates>${lng},${lat}</coordinates></Point>`;
}

function folder(name: string, placemarks: readonly string[]): string {
  if (placemarks.length === 0) return '';
  return `<Folder><name>${escapeHtml(name)}</name>${placemarks.join('')}</Folder>`;
}

function iconStyle(id: string, color: string, iconHref: string): string {
  return `<Style id="${id}"><IconStyle><color>${color}</color><Icon><href>${iconHref}</href></Icon></IconStyle></Style>`;
}

function circleFolder(circle: KmlCircle | null): string {
  if (!circle) return '';
  const outline = buildCirclePolygon(circle.lng, circle.lat, circle.radiusMiles).geometry;
  return folder('Count Circle', [
    placemark(`${circle.radiusMiles * 2}-mile circle`, CIRCLE_STYLE_ID, geometryKml(outline as GeoJsonGeometry)),
    placemark('Circle center', CIRCLE_STYLE_ID, pointKml(circle.lng, circle.lat)),
  ]);
}

type AreaFeature = ReturnType<typeof buildAreaFeatures>[number];

function areaStyle({ id, properties: p }: AreaFeature): string {
  return `<Style id="area-${id}"><LineStyle><color>${toKmlColor(p.strokeColor, 1)}</color><width>${p.lineWidth}</width></LineStyle><PolyStyle><color>${toKmlColor(p.fillColor, p.fillOpacity)}</color></PolyStyle></Style>`;
}

function areasKml(areas: readonly AreaBoundaryItem[], notCountedAreaCodes: readonly string[]) {
  const features = buildAreaFeatures(areas, notCountedAreaCodes);
  const styles = features.map(areaStyle);
  const placemarks = features.map(({ id, properties: p, geometry }) =>
    placemark(
      areaDisplayName(p.code),
      `area-${id}`,
      geometryKml(geometry),
      p.label && p.label !== p.code ? `<p>${escapeHtml(p.label)}</p>` : undefined
    )
  );
  return { styles, folder: folder('Areas', placemarks) };
}

function placesFolder(places: readonly AreaBoundaryItem[]): string {
  return folder('Places', places.map((p) => placemark(p.label ?? p.code, PLACE_STYLE_ID, geometryKml(p.boundary_geojson))));
}

function areaLineHtml(area: string | null, hasAreas: boolean): string {
  return hasAreas ? `<p>Area: ${escapeHtml(areaLabel(area))}</p>` : '';
}

function hotspotPlacemark(h: WithArea<EbirdHotspot>, hasAreas: boolean): string {
  const description =
    `<p>All-time species: ${h.numSpeciesAllTime ?? '—'}</p>` +
    (h.latestObsDt ? `<p>Latest obs: ${escapeHtml(h.latestObsDt)}</p>` : '') +
    areaLineHtml(h.area, hasAreas) +
    `<p><a href="${EBIRD_SITE_URL}/hotspot/${encodeURIComponent(h.locId)}">Open in eBird</a></p>` +
    EBIRD_CREDIT_HTML;
  return placemark(h.locName, HOTSPOT_STYLE_ID, pointKml(h.lng, h.lat), description);
}

function sightingDescriptionHtml(s: WithArea<EbirdObservation>, hasAreas: boolean): string {
  return (
    `<p><em>${escapeHtml(s.sciName)}</em></p>` +
    `<p>Count: ${escapeHtml(s.howMany !== undefined ? String(s.howMany) : 'X (present)')}</p>` +
    `<p>Location: ${escapeHtml(s.locName)}</p>` +
    `<p>Date: ${escapeHtml(s.obsDt)}</p>` +
    areaLineHtml(s.area, hasAreas) +
    `<p><a href="${ebirdChecklistUrl(s.subId)}">View checklist</a></p>` +
    EBIRD_CREDIT_HTML
  );
}

function sightingPlacemark(s: WithArea<EbirdObservation>, hasAreas: boolean): string {
  return placemark(s.comName, SIGHTING_STYLE_ID, pointKml(s.lng, s.lat), sightingDescriptionHtml(s, hasAreas));
}

function notableSightingPlacemark(s: WithArea<EbirdObservation>, hasAreas: boolean): string {
  const description = `<p>${escapeHtml(notableReportLabel(s))}</p>${sightingDescriptionHtml(s, hasAreas)}`;
  return placemark(s.comName, NOTABLE_STYLE_ID, pointKml(s.lng, s.lat), description);
}

function kmlDocument(title: string, content: string): string {
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<kml xmlns="http://www.opengis.net/kml/2.2"><Document>' +
    `<name>${escapeHtml(title)}</name>${content}` +
    '</Document></kml>\n'
  );
}

/** @returns a KML document of the given circle, areas, hotspots, and notable and recent sightings, one folder per layer */
export function buildMapKml(input: MapKmlInput): string {
  const hasAreas = input.areas.length > 0;
  const areas = areasKml(input.areas, input.notCountedAreaCodes);
  const styles = [
    CIRCLE_STYLE,
    iconStyle(HOTSPOT_STYLE_ID, toKmlColor('#059669', 1), 'https://maps.google.com/mapfiles/kml/shapes/binoculars.png'),
    iconStyle(SIGHTING_STYLE_ID, toKmlColor('#d97706', 1), 'https://maps.google.com/mapfiles/kml/shapes/birds.png'),
    iconStyle(NOTABLE_STYLE_ID, toKmlColor('#dc2626', 1), 'https://maps.google.com/mapfiles/kml/shapes/birds.png'),
    iconStyle(PLACE_STYLE_ID, toKmlColor('#0f766e', 1), 'https://maps.google.com/mapfiles/kml/shapes/placemark_circle.png'),
    ...areas.styles,
  ];
  const body = [
    circleFolder(input.circle),
    areas.folder,
    placesFolder(input.places),
    folder('eBird Hotspots', input.hotspots.map((h) => hotspotPlacemark(h, hasAreas))),
    folder('Notable eBird Sightings', input.notableSightings.map((s) => notableSightingPlacemark(s, hasAreas))),
    folder('Recent eBird Sightings', input.sightings.map((s) => sightingPlacemark(s, hasAreas))),
  ].join('');
  const hasEbirdData = input.hotspots.length + input.notableSightings.length + input.sightings.length > 0;
  const credit = hasEbirdData ? `<description>${escapeHtml(EBIRD_CREDIT_HTML)}</description>` : '';
  return kmlDocument(input.title, `${credit}${styles.join('')}${body}`);
}

/** onX's import help doesn't mention MultiGeometry, so each part of a MultiPolygon becomes its own polygon. */
function singleGeometries(geometry: GeoJsonGeometry): GeoJsonGeometry[] {
  if (geometry.type !== 'MultiPolygon') return [geometry];
  return (geometry.coordinates as Position[][][]).map((coordinates) => ({ type: 'Polygon', coordinates }));
}

/**
 * An imported outline of the whole circle is left out when the circle itself is exported, so onX doesn't get it twice.
 * @returns a KML document of the circle, areas, and places, with no HTML descriptions or web icons, for onX Hunt's Web Map import
 */
export function buildOnxKml(input: OnxKmlInput): string {
  const features = buildAreaFeatures(input.areas, input.notCountedAreaCodes).filter(
    ({ properties: p }) => !(input.circle && p.isOuter)
  );
  const areaPlacemarks = features.flatMap(({ id, properties: p, geometry }) =>
    singleGeometries(geometry).map((single) =>
      placemark(p.label && p.label !== p.code ? p.label : areaDisplayName(p.code), `area-${id}`, geometryKml(single))
    )
  );
  const styles = [CIRCLE_STYLE, PLACE_COLOR_STYLE, ...features.map(areaStyle)].join('');
  const body = [circleFolder(input.circle), folder('Areas', areaPlacemarks), placesFolder(input.places)].join('');
  return kmlDocument(input.title, `${styles}${body}`);
}

/** Builds the map's KML and saves it as `<circle code>-map-<today>.kml`. */
export function downloadMapKml(circleCode: string, input: MapKmlInput) {
  downloadKml(circleCode, 'map', buildMapKml(input));
}

/** Builds the onX Hunt KML and saves it as `<circle code>-onx-hunt-<today>.kml`. */
export function downloadOnxKml(circleCode: string, input: OnxKmlInput) {
  downloadKml(circleCode, 'onx-hunt', buildOnxKml(input));
}

function downloadKml(circleCode: string, kind: 'map' | 'onx-hunt', kml: string) {
  const url = URL.createObjectURL(new Blob([kml], { type: 'application/vnd.google-earth.kml+xml' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${circleCode.replace(/[^A-Za-z0-9_-]+/g, '-')}-${kind}-${isoDay(new Date())}.kml`;
  link.click();
  URL.revokeObjectURL(url);
}

import { strFromU8, unzipSync } from 'fflate';
import { OUTER_CIRCLE_COLORS } from './cbcCircle.ts';
import { isLatitude, isLongitude } from '@birdspotter/birding-core/coordinates.ts';
import {
  BoundaryFileTooLargeError,
  InvalidCoordinatesError,
  InvalidGeoJsonError,
  InvalidKmlError,
  KmzMissingKmlError,
} from './errors.ts';
import { isRecord } from '@birdspotter/birding-core/http.ts';

export const KMZ_MAX_BYTES = 20_000_000;
export const KMZ_MAX_UNZIPPED_BYTES = 50_000_000;
// A point's code is its saved row key, so the prefix keeps a point named "12" from replacing area 12's outline.
const POINT_CODE_PREFIX = 'point:';
const CIRCLE_CENTER_MATCH_METERS = 100;
const CIRCLE_CENTER_DESCRIPTION = 'center_pointe';
const EARTH_RADIUS_METERS = 6_371_000;

export interface GeoJsonGeometry {
  type: 'Polygon' | 'MultiPolygon' | 'LineString' | 'Point';
  coordinates: unknown;
}

export interface ParsedAreaBoundary {
  code: string;
  name: string;
  description: string;
  geometry: GeoJsonGeometry;
  fillColor?: string;
  strokeColor?: string;
  isOuterCircle?: boolean;
}

const DISTINCT_PALETTE: Array<{ fill: string; stroke: string }> = [
  { fill: '#2563eb', stroke: '#1d4ed8' }, // Royal Blue
  { fill: '#16a34a', stroke: '#15803d' }, // Emerald Green
  { fill: '#ea580c', stroke: '#c2410c' }, // Burnt Orange
  { fill: '#9333ea', stroke: '#7e22ce' }, // Purple
  { fill: '#0891b2', stroke: '#0e7490' }, // Teal
  { fill: '#db2777', stroke: '#be185d' }, // Magenta
  { fill: '#ca8a04', stroke: '#a16207' }, // Gold
  { fill: '#dc2626', stroke: '#b91c1c' }, // Crimson
  { fill: '#4f46e5', stroke: '#4338ca' }, // Indigo
  { fill: '#65a30d', stroke: '#4d7c0f' }, // Olive Lime
  { fill: '#0284c7', stroke: '#0369a1' }, // Sky Blue
  { fill: '#d97706', stroke: '#b45309' }, // Amber
  { fill: '#c026d3', stroke: '#a21caf' }, // Fuchsia
  { fill: '#059669', stroke: '#047857' }, // Jade
  { fill: '#e11d48', stroke: '#be123c' }, // Rose
  { fill: '#475569', stroke: '#334155' }, // Slate
];

export function getPaletteColorForCode(code: string, index = 0): { fill: string; stroke: string } {
  let hash = index;
  for (let i = 0; i < code.length; i += 1) {
    hash = (hash * 31 + code.charCodeAt(i)) >>> 0;
  }
  return DISTINCT_PALETTE[hash % DISTINCT_PALETTE.length];
}

/**
 * Convert KML color (aabbggrr) to standard CSS hex (#rrggbb).
 */
function kmlColorToHex(kmlColor: string | null | undefined): string | null {
  if (!kmlColor) return null;
  const clean = kmlColor.trim().replace(/^#/, '');
  if (clean.length !== 8 || !/^[0-9a-fA-F]{8}$/.test(clean)) return null;
  const bb = clean.slice(2, 4);
  const gg = clean.slice(4, 6);
  const rr = clean.slice(6, 8);
  return `#${rr}${gg}${bb}`.toLowerCase();
}

export function isOuterCircleName(name: string): boolean {
  return /full\s+.*cbc|circle\s*boundary|15[- ]?mile|outer\s*circle/i.test(name);
}

function extractAreaCode(rawName: string, fallbackIndex: number): string {
  const trimmed = rawName.trim();
  if (!trimmed) return `A${fallbackIndex + 1}`;
  // A whole-circle outline is not an area, and "15-mile circle" would read as area 15.
  if (isOuterCircleName(trimmed)) return trimmed.slice(0, 28);

  // Match "Area #12", "Area 12", "Sector 4N", "Zone 3E", or leading "12 - Richfield"
  const labeled = trimmed.match(/^(?:area|sector|zone|territory)\s*#?\s*([0-9]{1,2}[A-Za-z]?)\b/i);
  if (labeled) return labeled[1].toUpperCase();

  const leading = trimmed.match(/^([0-9]{1,2}[A-Za-z]?)(?:\s*[-:\u2013\u2014]|$)/);
  if (leading) return leading[1].toUpperCase();

  return trimmed.slice(0, 28);
}

function isPosition(value: unknown): boolean {
  return Array.isArray(value) && value.length >= 2 && isLongitude(value[0]) && isLatitude(value[1]);
}

function isPositionList(value: unknown): boolean {
  return Array.isArray(value) && value.every(isPosition);
}

function isPolygonRings(value: unknown): boolean {
  return Array.isArray(value) && value.every(isPositionList);
}

type BoundaryGeometryType = Exclude<GeoJsonGeometry['type'], 'Point'>;

const COORDINATE_CHECKS: Record<BoundaryGeometryType, (coordinates: unknown) => boolean> = {
  LineString: isPositionList,
  Polygon: isPolygonRings,
  MultiPolygon: (coordinates) => Array.isArray(coordinates) && coordinates.every(isPolygonRings),
};

function isBoundaryGeometryType(value: unknown): value is BoundaryGeometryType {
  return typeof value === 'string' && Object.hasOwn(COORDINATE_CHECKS, value);
}

/** @throws InvalidCoordinatesError when a token is not a `lng,lat[,alt]` position on the globe */
function parseCoordinateString(coordText: string, featureName: string): [number, number][] {
  const tokens = coordText.trim().split(/\s+/).filter(Boolean);
  return tokens.map((token) => {
    const parts = token.split(',');
    const position = parts.map(Number);
    if (parts.length > 3 || parts.includes('') || !isPosition(position)) {
      throw new InvalidCoordinatesError(featureName);
    }
    return [position[0], position[1]];
  });
}

function parseKmlPolygon(polyEl: Element, featureName: string): [number, number][][] | null {
  const rings: [number, number][][] = [];

  const outerCoords = polyEl.querySelector('outerBoundaryIs coordinates');
  if (!outerCoords?.textContent) return null;
  const outerRing = parseCoordinateString(outerCoords.textContent, featureName);
  if (outerRing.length < 3) return null;
  rings.push(outerRing);

  const innerEls = polyEl.querySelectorAll('innerBoundaryIs coordinates');
  innerEls.forEach((el) => {
    if (el.textContent) {
      const hole = parseCoordinateString(el.textContent, featureName);
      if (hole.length >= 3) rings.push(hole);
    }
  });

  return rings;
}

function buildKmlStyleLookup(doc: Document): Map<string, { fill?: string; stroke?: string }> {
  const styles = new Map<string, { fill?: string; stroke?: string }>();

  Array.from(doc.getElementsByTagName('Style')).forEach((el) => {
    const id = el.getAttribute('id');
    if (!id) return;
    const polyColor = kmlColorToHex(el.querySelector('PolyStyle > color')?.textContent);
    const lineColor = kmlColorToHex(el.querySelector('LineStyle > color')?.textContent);
    styles.set(`#${id}`, {
      fill: polyColor ?? undefined,
      stroke: lineColor ?? undefined,
    });
  });

  // Resolve StyleMap -> normal Style
  Array.from(doc.getElementsByTagName('StyleMap')).forEach((el) => {
    const id = el.getAttribute('id');
    if (!id) return;
    const pairs = Array.from(el.getElementsByTagName('Pair'));
    const normalPair = pairs.find(
      (p) => p.getElementsByTagName('key')[0]?.textContent?.trim() === 'normal'
    );
    const styleUrl = normalPair?.getElementsByTagName('styleUrl')[0]?.textContent?.trim();
    if (styleUrl && styles.has(styleUrl)) {
      styles.set(`#${id}`, styles.get(styleUrl)!);
    }
  });

  return styles;
}

/** Numbers repeats in file order, so importing the same file again replaces its points rather than adding copies. */
function uniquePointCode(name: string, usedCodes: Set<string>): string {
  const base = `${POINT_CODE_PREFIX}${name}`;
  let code = base;
  for (let n = 2; usedCodes.has(code); n += 1) code = `${base} (${n})`;
  usedCodes.add(code);
  return code;
}

export function parseKmlText(kmlText: string): ParsedAreaBoundary[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(kmlText, 'application/xml');
  const parseError = doc.querySelector('parsererror');
  if (parseError) {
    throw new InvalidKmlError();
  }

  const styleMap = buildKmlStyleLookup(doc);
  const placemarks = Array.from(doc.getElementsByTagName('Placemark'));
  const results: ParsedAreaBoundary[] = [];
  const usedPointCodes = new Set<string>();

  placemarks.forEach((pm, idx) => {
    const name = pm.getElementsByTagName('name')[0]?.textContent?.trim() ?? '';
    const description = pm.getElementsByTagName('description')[0]?.textContent?.trim() ?? '';
    const code = extractAreaCode(name, idx);
    const outerCircle = isOuterCircleName(name);

    const styleUrl = pm.getElementsByTagName('styleUrl')[0]?.textContent?.trim() ?? '';
    const kmlStyle = styleMap.get(styleUrl);
    const fallback = getPaletteColorForCode(code, idx);

    const fillColor = outerCircle ? OUTER_CIRCLE_COLORS.fill : (kmlStyle?.fill ?? fallback.fill);
    const strokeColor = outerCircle ? OUTER_CIRCLE_COLORS.stroke : (kmlStyle?.stroke ?? fallback.stroke);

    const polygons = Array.from(pm.getElementsByTagName('Polygon'));
    if (polygons.length === 1) {
      const rings = parseKmlPolygon(polygons[0], name);
      if (rings) {
        results.push({
          code,
          name: name || code,
          description,
          geometry: { type: 'Polygon', coordinates: rings },
          fillColor,
          strokeColor,
          isOuterCircle: outerCircle,
        });
      }
      return;
    }

    if (polygons.length > 1) {
      const multiCoords = polygons
        .map((polygon) => parseKmlPolygon(polygon, name))
        .filter((r): r is [number, number][][] => r !== null);
      if (multiCoords.length > 0) {
        results.push({
          code,
          name: name || code,
          description,
          geometry: { type: 'MultiPolygon', coordinates: multiCoords },
          fillColor,
          strokeColor,
          isOuterCircle: outerCircle,
        });
      }
      return;
    }

    const lineCoords = pm.querySelector('LineString coordinates')?.textContent;
    if (lineCoords) {
      const coords = parseCoordinateString(lineCoords, name);
      if (coords.length >= 2) {
        results.push({
          code,
          name: name || code,
          description,
          geometry: { type: 'LineString', coordinates: coords },
          fillColor,
          strokeColor,
          isOuterCircle: outerCircle,
        });
      }
      return;
    }

    const pointName = name || `Point ${idx + 1}`;
    pm.querySelectorAll('Point coordinates').forEach((el) => {
      const positions = parseCoordinateString(el.textContent ?? '', name);
      if (positions.length !== 1) return;
      results.push({
        code: uniquePointCode(pointName, usedPointCodes),
        name: pointName,
        description,
        geometry: { type: 'Point', coordinates: positions[0] },
      });
    });
  });

  return results;
}

function isKmlEntry(name: string): boolean {
  return name.toLowerCase().endsWith('.kml');
}

/** @throws BoundaryFileTooLargeError when the archive or the KML inside it is over its size limit */
export function parseKmzBuffer(buffer: ArrayBuffer): ParsedAreaBoundary[] {
  if (buffer.byteLength > KMZ_MAX_BYTES) {
    throw new BoundaryFileTooLargeError('archive', buffer.byteLength, KMZ_MAX_BYTES);
  }
  let unzippedBytes = 0;
  const entries = unzipSync(new Uint8Array(buffer), {
    filter: (file) => {
      if (!isKmlEntry(file.name)) return false;
      // fflate inflates into a buffer of originalSize and copies stored entries at size, so the larger bounds the output.
      unzippedBytes += Math.max(file.size, file.originalSize);
      if (unzippedBytes > KMZ_MAX_UNZIPPED_BYTES) {
        throw new BoundaryFileTooLargeError('unzipped', unzippedBytes, KMZ_MAX_UNZIPPED_BYTES);
      }
      return true;
    },
  });
  const kmlNames = Object.keys(entries);

  if (kmlNames.length === 0) {
    throw new KmzMissingKmlError();
  }

  const primary =
    kmlNames.find((n) => n.toLowerCase() === 'doc.kml') ??
    kmlNames.find((n) => n.toLowerCase().endsWith('/doc.kml')) ??
    kmlNames[0];

  const kmlText = strFromU8(entries[primary]);
  return parseKmlText(kmlText);
}

/** @throws InvalidCoordinatesError when a line or polygon has a position that is not on the globe */
export function parseGeoJsonText(jsonText: string): ParsedAreaBoundary[] {
  const parsed: unknown = JSON.parse(jsonText);
  if (!isRecord(parsed) || parsed.type !== 'FeatureCollection' || !Array.isArray(parsed.features)) {
    throw new InvalidGeoJsonError();
  }

  const results: ParsedAreaBoundary[] = [];
  parsed.features.forEach((f: unknown, idx) => {
    if (!isRecord(f) || !isRecord(f.geometry) || !isBoundaryGeometryType(f.geometry.type)) return;
    const geometryType = f.geometry.type;
    const props = isRecord(f.properties) ? f.properties : {};
    const rawName = String(props.name ?? props.Name ?? props.area ?? props.code ?? '').trim();
    if (!COORDINATE_CHECKS[geometryType](f.geometry.coordinates)) throw new InvalidCoordinatesError(rawName);
    const description = String(props.description ?? props.Description ?? '').trim();
    const code = extractAreaCode(rawName, idx);
    const outerCircle = isOuterCircleName(rawName);
    const fallback = getPaletteColorForCode(code, idx);

    results.push({
      code,
      name: rawName || code,
      description,
      geometry: { type: geometryType, coordinates: f.geometry.coordinates },
      fillColor: outerCircle ? OUTER_CIRCLE_COLORS.fill : fallback.fill,
      strokeColor: outerCircle ? OUTER_CIRCLE_COLORS.stroke : fallback.stroke,
      isOuterCircle: outerCircle,
    });
  });

  return results;
}

/** Picks the parser from the file name: .kmz, .kml, and otherwise GeoJSON. */
export async function parseBoundaryFile(file: File): Promise<ParsedAreaBoundary[]> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.kmz')) return parseKmzBuffer(await file.arrayBuffer());
  if (lower.endsWith('.kml')) return parseKmlText(await file.text());
  return parseGeoJsonText(await file.text());
}

export function computeGeometryCenter(geometry: GeoJsonGeometry): [number, number] | null {
  let minLng = Infinity;
  let maxLng = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;

  function visit(coords: unknown) {
    if (!Array.isArray(coords)) return;
    if (typeof coords[0] === 'number' && typeof coords[1] === 'number') {
      const [lng, lat] = coords as [number, number];
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      return;
    }
    for (const child of coords) visit(child);
  }

  visit(geometry.coordinates);
  if (!Number.isFinite(minLng)) return null;
  return [(minLng + maxLng) / 2, (minLat + maxLat) / 2];
}

export function computeCollectionCenter(boundaries: ParsedAreaBoundary[]): [number, number] | null {
  let minLng = Infinity;
  let maxLng = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;

  function visit(coords: unknown) {
    if (!Array.isArray(coords)) return;
    if (typeof coords[0] === 'number' && typeof coords[1] === 'number') {
      const [lng, lat] = coords as [number, number];
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      return;
    }
    for (const child of coords) visit(child);
  }

  for (const b of boundaries) {
    if (b.geometry.type !== 'Point') visit(b.geometry.coordinates);
  }
  if (!Number.isFinite(minLng)) return null;
  return [Number(((minLng + maxLng) / 2).toFixed(5)), Number(((minLat + maxLat) / 2).toFixed(5))];
}

function metersBetween([lngA, latA]: readonly [number, number], [lngB, latB]: readonly [number, number]): number {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const x = toRadians(lngB - lngA) * Math.cos(toRadians((latA + latB) / 2));
  const y = toRadians(latB - latA);
  return EARTH_RADIUS_METERS * Math.hypot(x, y);
}

/**
 * The map already pins the circle center, so a file's own center point would draw a second pin there.
 * @param center the circle center as `[lng, lat]`
 * @returns the boundaries without points marked `Center_Pointe` or within `CIRCLE_CENTER_MATCH_METERS` of the center
 */
export function withoutCircleCenterPoints(
  boundaries: readonly ParsedAreaBoundary[],
  center: readonly [number, number]
): ParsedAreaBoundary[] {
  return boundaries.filter(({ geometry, description }) => {
    if (geometry.type !== 'Point') return true;
    if (description.trim().toLowerCase() === CIRCLE_CENTER_DESCRIPTION) return false;
    return metersBetween(geometry.coordinates as [number, number], center) > CIRCLE_CENTER_MATCH_METERS;
  });
}

import { fetchAudubonCircleDetails } from './audubonCirclePage.ts';
import { isLatitude, isLongitude } from './coordinates.ts';
import { AudubonProxyUnavailableError, AudubonRequestError, AudubonUnreachableError } from './errors.ts';
import { FETCH_TIMEOUT_MS, isRecord, isRequestFailure } from './http.ts';
import { distanceMiles, type LngLat } from './nearby.ts';

export const MIN_CIRCLE_SEARCH_LENGTH = 2;

/** Most circles a search lists. */
const MAX_CIRCLE_RESULTS = 20;
// The layer returns circles in no set order, so a nearby search asks for more and keeps the nearest.
const MAX_NEARBY_CANDIDATES = 100;

export interface AudubonCircleResult {
  code: string;
  name: string;
  state: string;
  lat: number;
  lng: number;
  source: 'audubon';
  joinUrl: string;
  compilerName?: string;
  compilerEmail?: string;
  countDate?: string;
  /** True when count date and compiler came from the Audubon circle page */
  hasAudubonPageDetails?: boolean;
}

interface ArcGisLayerMeta {
  url: string;
  codeField: string;
  nameField: string;
  stateField: string | null;
  latField: string | null;
  lngField: string | null;
  compilerNameField: string | null;
  compilerEmailField: string | null;
  countDateField: string | null;
}

const ARCGIS_QUERIES = [
  'type:"Feature Service" title:"Christmas Bird Count"',
  'type:"Feature Service" title:"CBC" "Audubon"',
];

// Public search also returns third-party copies of old counts; only Audubon's own accounts are trusted.
const AUDUBON_OWNER_SUFFIX = '_audubon';

let cachedLayerMeta: ArcGisLayerMeta | null = null;

/**
 * @returns the parsed body, or null when the request fails, times out, answers with an error status,
 *   or is not JSON. Every caller has a fallback source to move on to.
 */
async function fetchOptionalJson(url: string): Promise<unknown> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!res.ok) return null;
    return (await res.json()) as unknown;
  } catch (err) {
    if (isRequestFailure(err)) return null;
    throw err;
  }
}

async function inspectFeatureLayer(serviceUrl: string): Promise<ArcGisLayerMeta | null> {
  const cleanUrl = serviceUrl.replace(/\/$/, '');
  const layerUrl = `${cleanUrl}/0`;
  const meta = await fetchOptionalJson(`${layerUrl}?f=json`);
  if (!isRecord(meta) || !Array.isArray(meta.fields)) return null;
  const names = meta.fields.flatMap((f: unknown) => (isRecord(f) && typeof f.name === 'string' ? [f.name] : []));
  const findField = (candidates: string[]) =>
    names.find((n) => candidates.some((c) => n.toLowerCase() === c.toLowerCase())) ?? null;

  const codeField = findField(['Abbrev', 'Circle_Code', 'CircleCode', 'CODE', 'CBC_Code']);
  const nameField = findField(['Name', 'Circle_Name', 'CircleName', 'NAME', 'CBC_Name']);
  if (!codeField || !nameField) return null;

  return {
    url: layerUrl,
    codeField,
    nameField,
    stateField: findField(['Subnational_code', 'State', 'STATE', 'State_Prov']),
    latField: findField(['Latitude', 'LAT', 'Center_Lat']),
    lngField: findField(['Longitude', 'LNG', 'LON', 'Center_Lng']),
    compilerNameField: findField(['Compiler', 'Compiler_Name', 'CompilerName', 'Contact_Name', 'ContactName', 'FirstName', 'First_Name']),
    compilerEmailField: findField(['Email', 'Compiler_Email', 'CompilerEmail', 'Contact_Email', 'EmailAddress', 'EmailAddre', 'Email_Address']),
    countDateField: findField(['Cnt_dt', 'Count_Date', 'CountDate', 'Date', 'CBC_Date', 'Cnt_Date', 'Current_Date']),
  };
}

async function discoverAudubonLayer(): Promise<ArcGisLayerMeta | null> {
  if (cachedLayerMeta) return cachedLayerMeta;

  for (const q of ARCGIS_QUERIES) {
    const searchUrl =
      'https://www.arcgis.com/sharing/rest/search?q=' +
      encodeURIComponent(q) +
      '&sortField=modified&sortOrder=desc&num=25&f=json';
    const data = await fetchOptionalJson(searchUrl);
    const items: unknown[] = isRecord(data) && Array.isArray(data.results) ? data.results : [];
    for (const item of items) {
      if (!isRecord(item) || typeof item.url !== 'string' || typeof item.owner !== 'string') continue;
      if (!/FeatureServer/i.test(item.url) || !item.owner.endsWith(AUDUBON_OWNER_SUFFIX)) continue;
      const inspected = await inspectFeatureLayer(item.url);
      if (inspected) {
        cachedLayerMeta = inspected;
        return inspected;
      }
    }
  }
  return null;
}

/** Escapes LIKE wildcards and quotes so the term matches only itself with `ESCAPE '\'`. */
function toLikeLiteral(term: string): string {
  return term.replace(/[\\%_]/g, '\\$&').replace(/'/g, "''");
}

function textField(attrs: Record<string, unknown>, field: string | null): string {
  return field ? String(attrs[field] ?? '').trim() : '';
}

function compilerNameOf(layer: ArcGisLayerMeta, attrs: Record<string, unknown>): string {
  const name = textField(attrs, layer.compilerNameField);
  const lastName = attrs['LastName'] ?? attrs['Last_Name'];
  if (/^first_?name$/i.test(layer.compilerNameField ?? '') && lastName) {
    return `${name} ${String(lastName).trim()}`.trim();
  }
  return name;
}

function countDateOf(layer: ArcGisLayerMeta, attrs: Record<string, unknown>): string {
  if (!layer.countDateField || attrs[layer.countDateField] == null) return '';
  const rawDate = attrs[layer.countDateField];
  if (typeof rawDate === 'number' && rawDate > 100000000000) {
    return new Date(rawDate).toISOString().slice(0, 10);
  }
  return String(rawDate).trim();
}

function featureToResult(layer: ArcGisLayerMeta, feature: unknown): AudubonCircleResult | null {
  if (!isRecord(feature)) return null;
  const attrs = isRecord(feature.attributes) ? feature.attributes : {};
  const geometry = isRecord(feature.geometry) ? feature.geometry : {};
  const code = textField(attrs, layer.codeField).toUpperCase();
  const lat = Number((layer.latField ? attrs[layer.latField] : undefined) ?? geometry.y);
  const lng = Number((layer.lngField ? attrs[layer.lngField] : undefined) ?? geometry.x);
  if (!code || !isLatitude(lat) || !isLongitude(lng)) return null;

  return {
    code,
    name: textField(attrs, layer.nameField) || code,
    state: textField(attrs, layer.stateField),
    lat: Number(lat.toFixed(5)),
    lng: Number(lng.toFixed(5)),
    source: 'audubon',
    joinUrl: 'https://cbc.audubon.org/en/join',
    compilerName: compilerNameOf(layer, attrs) || undefined,
    compilerEmail: textField(attrs, layer.compilerEmailField) || undefined,
    countDate: countDateOf(layer, attrs) || undefined,
  };
}

async function queryAudubonLayer(
  layer: ArcGisLayerMeta,
  filter: Readonly<Record<string, string>>,
  recordCount: number
): Promise<AudubonCircleResult[]> {
  const params = new URLSearchParams({
    ...filter,
    outFields: '*',
    outSR: '4326',
    // Center fields make the outline, the bulk of each answer, unneeded.
    returnGeometry: String(!(layer.latField && layer.lngField)),
    resultRecordCount: String(recordCount),
    f: 'json',
  });
  const data = await fetchOptionalJson(`${layer.url}/query?${params.toString()}`);
  const features: unknown[] = isRecord(data) && Array.isArray(data.features) ? data.features : [];
  return features.flatMap((f) => featureToResult(layer, f) ?? []);
}

function codeOrNameFilter(layer: ArcGisLayerMeta, term: string): Record<string, string> {
  const pattern = `'%${toLikeLiteral(term)}%' ESCAPE '\\'`;
  return { where: `UPPER(${layer.codeField}) LIKE ${pattern} OR UPPER(${layer.nameField}) LIKE ${pattern}` };
}

function withinMilesFilter([lng, lat]: LngLat, radiusMiles: number): Record<string, string> {
  return {
    where: '1=1',
    geometry: `${lng},${lat}`,
    geometryType: 'esriGeometryPoint',
    inSR: '4326',
    spatialRel: 'esriSpatialRelIntersects',
    distance: String(radiusMiles),
    units: 'esriSRUnit_StatuteMile',
  };
}

function exactCodeFirstThenName(term: string) {
  return (a: AudubonCircleResult, b: AudubonCircleResult): number => {
    if (a.code === term && b.code !== term) return -1;
    if (b.code === term && a.code !== term) return 1;
    return a.name.localeCompare(b.name);
  };
}

/**
 * Searches Audubon's ArcGIS circle layer by code or name, exact code first, then by name.
 * @returns no circles when the search text is too short, or the layer cannot be found or read
 */
export async function searchAudubonCircles(query: string): Promise<AudubonCircleResult[]> {
  const term = query.trim().toUpperCase();
  if (term.length < MIN_CIRCLE_SEARCH_LENGTH) return [];

  const layer = await discoverAudubonLayer();
  const results = layer ? await queryAudubonLayer(layer, codeOrNameFilter(layer, term), MAX_CIRCLE_RESULTS) : [];
  return results.sort(exactCodeFirstThenName(term));
}

/**
 * Finds Audubon's circles within the distance of a point, nearest center first.
 * @returns at most 20 circles; none when the layer cannot be found or read
 */
export async function findAudubonCirclesNear(at: LngLat, radiusMiles: number): Promise<AudubonCircleResult[]> {
  const layer = await discoverAudubonLayer();
  if (!layer) return [];
  const results = await queryAudubonLayer(layer, withinMilesFilter(at, radiusMiles), MAX_NEARBY_CANDIDATES);
  const milesAway = (result: AudubonCircleResult) => distanceMiles(at, [result.lng, result.lat]);
  return results
    .map((result) => ({ result, miles: milesAway(result) }))
    .sort((a, b) => a.miles - b.miles)
    .slice(0, MAX_CIRCLE_RESULTS)
    .map(({ result }) => result);
}

/**
 * Fills count date, compiler, center, and page link from the Audubon circle page.
 * Returns the result unchanged when the page is unreachable or lacks the circle.
 */
export async function withAudubonPageDetails(result: AudubonCircleResult): Promise<AudubonCircleResult> {
  let details;
  try {
    details = await fetchAudubonCircleDetails(result.code);
  } catch (err) {
    // The ArcGIS data is still usable when the page cannot be reached.
    if (isPageUnreachable(err)) return result;
    throw err;
  }
  if (!details) return result;
  return {
    ...result,
    name: details.name,
    state: details.stateProvince ?? result.state,
    lat: details.lat,
    lng: details.lng,
    joinUrl: details.pageUrl,
    compilerName: details.compilerName ?? result.compilerName,
    compilerEmail: details.compilerEmail ?? result.compilerEmail,
    countDate: details.countDate ?? result.countDate,
    hasAudubonPageDetails: true,
  };
}

function isPageUnreachable(err: unknown): boolean {
  return (
    err instanceof AudubonProxyUnavailableError ||
    err instanceof AudubonRequestError ||
    err instanceof AudubonUnreachableError
  );
}

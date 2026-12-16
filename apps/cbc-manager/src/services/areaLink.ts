import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate';
import { simplify } from '@turf/simplify';
import type { LineString, MultiPolygon, Polygon, Position } from 'geojson';
import { isLatitude, isLongitude } from '@birdspotter/birding-core/coordinates.ts';
import { isRecord } from '@birdspotter/birding-core/http.ts';
import { fromBase64Url, toBase64Url } from './base64Url.ts';
import { isEffortFormUrl, type EffortShare } from './effortShare.ts';
import { isPlainEmail } from './plainEmail.ts';
import { isDeltaList, packLine, SIMPLIFY_TOLERANCES_DEGREES, toScaled, unpackLine } from './packedLine.ts';

export type AreaOutlineGeometry = Polygon | MultiPolygon | LineString;

export interface AreaLeader {
  readonly name: string;
  readonly phone?: string;
  readonly email?: string;
}

export interface AreaLinkData extends AreaLinkFields {
  readonly outline: AreaOutlineGeometry;
}

/** Everything an area link carries but the outline. */
export interface AreaLinkFields {
  readonly circleCode: string;
  readonly circleName: string;
  /** [longitude, latitude] */
  readonly circleCenter: readonly [number, number];
  readonly areaCode: string;
  readonly areaLabel?: string;
  readonly leaders: readonly AreaLeader[];
  /** The compiler's free-text note for the area's counters. Anyone with the link can read it. */
  readonly note?: string;
  /** Where counters send their effort. Always a plain address (`isPlainEmail`). */
  readonly resultsEmail?: string;
  /** Absent means email. A form address is always `https` (`isEffortFormUrl`). */
  readonly effortShare?: EffortShare;
}

export interface AreaLink {
  readonly url: string;
  /** The URL's length in UTF-8 bytes, the count a QR code holds. */
  readonly bytes: number;
  readonly pointsIn: number;
  readonly pointsKept: number;
  /** The outline the link carries, or that its outline code names: the area's, simplified to fit a QR code. */
  readonly outline: AreaOutlineGeometry;
}

/** A link whose outline sits on the CBC data server under `outlineCode`, read before the area can be used. */
export interface ShortAreaLinkData {
  readonly fields: AreaLinkFields;
  readonly outlineCode: string;
}

export type DecodedAreaLink =
  | { readonly kind: 'full'; readonly data: AreaLinkData }
  | { readonly kind: 'short'; readonly link: ShortAreaLinkData };

/** Byte-mode capacity of the largest QR code (version 40) at medium error correction. */
export const QR_MAX_BYTES_MEDIUM = 2331;
export const AREA_LINK_FORMAT_VERSION = 5;
/** Counted in UTF-16 code units, as a textarea's `maxLength` and `String.length` count. */
export const AREA_NOTE_MAX_LENGTH = 300;
// Saved areas on counters' phones are stored as version 1 payloads, so the reader keeps it.
const FORMAT_VERSION_WITHOUT_NOTE = 1;
const FORMAT_VERSION_WITHOUT_RESULTS_EMAIL = 2;
const FORMAT_VERSION_WITHOUT_EFFORT_SHARE = 3;
const FORMAT_VERSION_WITHOUT_OUTLINE_CODE = 4;
const READABLE_FORMAT_VERSIONS: readonly unknown[] = [
  FORMAT_VERSION_WITHOUT_NOTE,
  FORMAT_VERSION_WITHOUT_RESULTS_EMAIL,
  FORMAT_VERSION_WITHOUT_EFFORT_SHARE,
  FORMAT_VERSION_WITHOUT_OUTLINE_CODE,
  AREA_LINK_FORMAT_VERSION,
];
const OUTLINE_CODE = /^[A-Za-z0-9_-]{11}$/;

export function isOutlineCode(value: unknown): value is string {
  return typeof value === 'string' && OUTLINE_CODE.test(value);
}

const MAX_OUTLINE_POINTS = 20_000;
const MIN_RING_POINTS = 4;
const MIN_LINE_POINTS = 2;

const TYPE_CODES = { Polygon: 'P', MultiPolygon: 'M', LineString: 'L' } as const;
type TypeCode = (typeof TYPE_CODES)[keyof typeof TYPE_CODES];

interface PackedLeader {
  readonly n: string;
  readonly p?: string;
  readonly e?: string;
}

interface PackedOutline {
  readonly t: TypeCode;
  readonly p: readonly (readonly (readonly number[])[])[];
}

interface PackedFields {
  readonly v: number;
  readonly c: string;
  readonly n: string;
  readonly o: readonly [number, number];
  readonly a: string;
  readonly b?: string;
  readonly l?: readonly PackedLeader[];
  readonly m?: string;
  readonly r?: string;
  /** Effort share: absent for email. */
  readonly s?: 'form' | 'none';
  /** The form address, present only with `s: 'form'`. */
  readonly f?: string;
}

/** A link holds either the packed outline or, from version 5, `k`, the code the outline is stored under. */
type PackedAreaLink = PackedFields & (PackedOutline | { readonly k: string });

export class InvalidAreaLinkError extends Error {
  readonly reason: string;

  constructor(reason: string) {
    super('areaLink: the link does not hold a readable area');
    this.name = 'InvalidAreaLinkError';
    this.reason = reason;
  }
}

export class UnsupportedAreaLinkVersionError extends Error {
  readonly version: unknown;

  constructor(version: unknown) {
    super('areaLink: the link was made by a newer or unknown version of the app');
    this.name = 'UnsupportedAreaLinkVersionError';
    this.version = version;
  }
}

export class AreaNoteTooLongError extends Error {
  readonly length: number;

  constructor(length: number) {
    super(`areaLink: the area note is longer than ${AREA_NOTE_MAX_LENGTH} characters`);
    this.name = 'AreaNoteTooLongError';
    this.length = length;
  }
}

export class ResultsEmailNotPlainError extends Error {
  readonly email: string;

  constructor(email: string) {
    super('areaLink: the results email is not one plain address');
    this.name = 'ResultsEmailNotPlainError';
    this.email = email;
  }
}

export class EffortFormUrlNotHttpsError extends Error {
  readonly url: string;

  constructor(url: string) {
    super('areaLink: the effort form address is not one https address');
    this.name = 'EffortFormUrlNotHttpsError';
    this.url = url;
  }
}

export class AreaLinkTooLargeError extends Error {
  readonly bytes: number;

  constructor(bytes: number) {
    super('areaLink: the area does not fit a QR code even after simplifying its outline');
    this.name = 'AreaLinkTooLargeError';
    this.bytes = bytes;
  }
}

function isPosition(value: unknown): value is Position {
  return Array.isArray(value) && value.length >= 2 && isLongitude(value[0]) && isLatitude(value[1]);
}

function isLine(value: unknown, minPoints: number): value is Position[] {
  return Array.isArray(value) && value.length >= minPoints && value.every(isPosition);
}

function isRings(value: unknown): value is Position[][] {
  return Array.isArray(value) && value.length > 0 && value.every((ring) => isLine(ring, MIN_RING_POINTS));
}

/** @returns the geometry typed for an area link, or null when it is a point or its coordinates are malformed */
export function toAreaOutlineGeometry(geometry: { readonly type: string; readonly coordinates: unknown }): AreaOutlineGeometry | null {
  const { type, coordinates } = geometry;
  if (type === 'Polygon' && isRings(coordinates)) return { type, coordinates };
  if (type === 'MultiPolygon' && Array.isArray(coordinates) && coordinates.length > 0 && coordinates.every(isRings)) {
    return { type, coordinates };
  }
  if (type === 'LineString' && isLine(coordinates, MIN_LINE_POINTS)) return { type, coordinates };
  return null;
}

function readLine(deltas: readonly number[]): Position[] {
  const line = unpackLine(deltas);
  if (!line) throw new InvalidAreaLinkError('position off the globe');
  return line;
}

function geometryParts(geometry: AreaOutlineGeometry): Position[][][] {
  if (geometry.type === 'Polygon') return [geometry.coordinates];
  if (geometry.type === 'MultiPolygon') return geometry.coordinates;
  return [[geometry.coordinates]];
}

function countPoints(geometry: AreaOutlineGeometry): number {
  return geometryParts(geometry)
    .flat()
    .reduce((total, line) => total + line.length, 0);
}

function packLeader(leader: AreaLeader): PackedLeader {
  return {
    n: leader.name,
    ...(leader.phone ? { p: leader.phone } : {}),
    ...(leader.email ? { e: leader.email } : {}),
  };
}

function packEffortShare(share: EffortShare | undefined): Pick<PackedFields, 's' | 'f'> {
  if (!share || share.kind === 'email') return {};
  if (share.kind === 'none') return { s: 'none' };
  if (!isEffortFormUrl(share.url)) throw new EffortFormUrlNotHttpsError(share.url);
  return { s: 'form', f: share.url };
}

function packOutline(outline: AreaOutlineGeometry): PackedOutline {
  return { t: TYPE_CODES[outline.type], p: geometryParts(outline).map((part) => part.map((line) => packLine(line))) };
}

/** @returns the outline as the CBC data server stores it: the link's packed `t` and `p` fields as JSON */
export function outlineBody(outline: AreaOutlineGeometry): string {
  return JSON.stringify(packOutline(outline));
}

function packFields(fields: AreaLinkFields): PackedFields {
  const note = fields.note?.trim() ? fields.note : undefined;
  if (note && note.length > AREA_NOTE_MAX_LENGTH) throw new AreaNoteTooLongError(note.length);
  const resultsEmail = fields.resultsEmail?.trim();
  if (resultsEmail !== undefined && !isPlainEmail(resultsEmail)) throw new ResultsEmailNotPlainError(resultsEmail);
  return {
    v: AREA_LINK_FORMAT_VERSION,
    c: fields.circleCode,
    n: fields.circleName,
    o: [toScaled(fields.circleCenter[0]), toScaled(fields.circleCenter[1])],
    a: fields.areaCode,
    ...(fields.areaLabel ? { b: fields.areaLabel } : {}),
    ...(fields.leaders.length > 0 ? { l: fields.leaders.map(packLeader) } : {}),
    ...(note ? { m: note } : {}),
    ...(resultsEmail ? { r: resultsEmail } : {}),
    ...packEffortShare(fields.effortShare),
  };
}

function toPayload(packed: PackedAreaLink): string {
  return toBase64Url(deflateSync(strToU8(JSON.stringify(packed)), { level: 9 }));
}

/**
 * @returns the base64url text that goes after `#` in an area link that carries its outline
 * @throws AreaNoteTooLongError when the note is over `AREA_NOTE_MAX_LENGTH`, since the reader would reject it
 * @throws ResultsEmailNotPlainError when the results email is not a plain address, since the reader would reject it
 * @throws EffortFormUrlNotHttpsError when the effort form address is not https, since the reader would reject it
 */
export function encodeAreaLink(data: AreaLinkData): string {
  return toPayload({ ...packFields(data), ...packOutline(data.outline) });
}

/**
 * @returns the base64url text that goes after `#` in an area link whose outline is stored under `outlineCode`
 * @throws as `encodeAreaLink` does, and InvalidAreaLinkError when the code is not one the reader accepts
 */
export function encodeShortAreaLink(fields: AreaLinkFields, outlineCode: string): string {
  if (!isOutlineCode(outlineCode)) throw new InvalidAreaLinkError('malformed outline code');
  return toPayload({ ...packFields(fields), k: outlineCode });
}

function isText(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

function isOptionalText(value: unknown): value is string | undefined {
  return value === undefined || isText(value);
}

function isPackedParts(value: unknown): value is number[][][] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((part) => Array.isArray(part) && part.length > 0 && part.every(isDeltaList))
  );
}

function isTypeCode(value: unknown): value is TypeCode {
  return value === 'P' || value === 'M' || value === 'L';
}

function readPacked(payload: string): unknown {
  if (payload.length > QR_MAX_BYTES_MEDIUM) throw new InvalidAreaLinkError('longer than a QR code holds');
  try {
    return JSON.parse(strFromU8(inflateSync(fromBase64Url(payload))));
  } catch {
    throw new InvalidAreaLinkError('not compressed area data');
  }
}

function readLeader(value: unknown): AreaLeader {
  if (!isRecord(value) || !isText(value.n) || !isOptionalText(value.p) || !isOptionalText(value.e)) {
    throw new InvalidAreaLinkError('malformed leader');
  }
  return {
    name: value.n,
    ...(value.p !== undefined ? { phone: value.p } : {}),
    ...(value.e !== undefined ? { email: value.e } : {}),
  };
}

function readLeaders(value: unknown): AreaLeader[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new InvalidAreaLinkError('malformed leaders');
  return value.map(readLeader);
}

function readNote(version: unknown, value: unknown): string | undefined {
  if (version === FORMAT_VERSION_WITHOUT_NOTE || value === undefined) return undefined;
  if (!isText(value) || value.length > AREA_NOTE_MAX_LENGTH) throw new InvalidAreaLinkError('malformed note');
  return value;
}

function readResultsEmail(version: unknown, value: unknown): string | undefined {
  if (version === FORMAT_VERSION_WITHOUT_NOTE || version === FORMAT_VERSION_WITHOUT_RESULTS_EMAIL) return undefined;
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value !== value.trim() || !isPlainEmail(value)) {
    throw new InvalidAreaLinkError('malformed results email');
  }
  return value;
}

function readEffortShare(version: unknown, kind: unknown, url: unknown): EffortShare | undefined {
  if (version === FORMAT_VERSION_WITHOUT_NOTE || version === FORMAT_VERSION_WITHOUT_RESULTS_EMAIL) return undefined;
  if (version === FORMAT_VERSION_WITHOUT_EFFORT_SHARE) return undefined;
  if (kind === undefined && url === undefined) return undefined;
  if (kind === 'none' && url === undefined) return { kind: 'none' };
  if (kind === 'form' && typeof url === 'string' && isEffortFormUrl(url)) return { kind: 'form', url };
  throw new InvalidAreaLinkError('malformed effort share');
}

function partsToGeometry(type: TypeCode, parts: Position[][][]): AreaOutlineGeometry | null {
  if (type === 'M') return toAreaOutlineGeometry({ type: 'MultiPolygon', coordinates: parts });
  if (parts.length !== 1) return null;
  if (type === 'P') return toAreaOutlineGeometry({ type: 'Polygon', coordinates: parts[0] });
  if (parts[0].length !== 1) return null;
  return toAreaOutlineGeometry({ type: 'LineString', coordinates: parts[0][0] });
}

function readOutline(type: unknown, parts: unknown): AreaOutlineGeometry {
  if (!isTypeCode(type) || !isPackedParts(parts)) throw new InvalidAreaLinkError('missing outline');
  const outline = partsToGeometry(
    type,
    parts.map((part) => part.map(readLine))
  );
  if (!outline) throw new InvalidAreaLinkError('malformed outline');
  if (countPoints(outline) > MAX_OUTLINE_POINTS) throw new InvalidAreaLinkError('too many points');
  return outline;
}

function readFields(packed: Record<string, unknown>): AreaLinkFields {
  if (!isText(packed.c) || !isText(packed.n) || !isText(packed.a) || !isOptionalText(packed.b)) {
    throw new InvalidAreaLinkError('missing circle or area');
  }
  if (!isDeltaList(packed.o) || packed.o.length !== 2) throw new InvalidAreaLinkError('missing circle center');
  const [lng, lat] = readLine(packed.o)[0];
  const note = readNote(packed.v, packed.m);
  const resultsEmail = readResultsEmail(packed.v, packed.r);
  const effortShare = readEffortShare(packed.v, packed.s, packed.f);
  return {
    circleCode: packed.c,
    circleName: packed.n,
    circleCenter: [lng, lat],
    areaCode: packed.a,
    ...(packed.b !== undefined ? { areaLabel: packed.b } : {}),
    leaders: readLeaders(packed.l),
    ...(note !== undefined ? { note } : {}),
    ...(resultsEmail !== undefined ? { resultsEmail } : {}),
    ...(effortShare !== undefined ? { effortShare } : {}),
  };
}

function readOutlineCode(version: unknown, value: unknown): string | null {
  if (version !== AREA_LINK_FORMAT_VERSION || value === undefined) return null;
  if (!isOutlineCode(value)) throw new InvalidAreaLinkError('malformed outline code');
  return value;
}

/**
 * @param payload the text after `#` in an area link
 * @returns the area, or its other fields and the code of the outline still to be read
 * @throws InvalidAreaLinkError when the payload is damaged or not an area link
 * @throws UnsupportedAreaLinkVersionError when the payload has a format version this code does not read
 */
export function decodeAnyAreaLink(payload: string): DecodedAreaLink {
  const packed = readPacked(payload);
  if (!isRecord(packed)) throw new InvalidAreaLinkError('not an object');
  if (!READABLE_FORMAT_VERSIONS.includes(packed.v)) throw new UnsupportedAreaLinkVersionError(packed.v);
  const fields = readFields(packed);
  const outlineCode = readOutlineCode(packed.v, packed.k);
  if (outlineCode !== null) {
    if (packed.t !== undefined || packed.p !== undefined) throw new InvalidAreaLinkError('both outline and outline code');
    return { kind: 'short', link: { fields, outlineCode } };
  }
  return { kind: 'full', data: { ...fields, outline: readOutline(packed.t, packed.p) } };
}

/**
 * @param payload the text after `#` in an area link that carries its outline, as every saved area does
 * @throws InvalidAreaLinkError when the payload is damaged, not an area link, or holds an outline code in place of the outline
 * @throws UnsupportedAreaLinkVersionError when the payload has a format version this code does not read
 */
export function decodeAreaLink(payload: string): AreaLinkData {
  const decoded = decodeAnyAreaLink(payload);
  if (decoded.kind === 'short') throw new InvalidAreaLinkError('outline not in the link');
  return decoded.data;
}

/**
 * @param body the stored outline, as `outlineBody` wrote it
 * @returns the area with the outline read from the body
 * @throws InvalidAreaLinkError when the body is not a readable outline
 */
export function withStoredOutline(fields: AreaLinkFields, body: string): AreaLinkData {
  let packed: unknown;
  try {
    packed = JSON.parse(body);
  } catch {
    throw new InvalidAreaLinkError('stored outline is not JSON');
  }
  if (!isRecord(packed)) throw new InvalidAreaLinkError('stored outline is not an object');
  return { ...fields, outline: readOutline(packed.t, packed.p) };
}

function simplified(geometry: AreaOutlineGeometry, toleranceDegrees: number): AreaOutlineGeometry {
  if (toleranceDegrees === 0) return geometry;
  return simplify(geometry, { tolerance: toleranceDegrees, highQuality: true });
}

/**
 * Simplifies the outline step by step until the link fits one QR code at medium error correction.
 * @param baseUrl the CBC Scout page the link opens
 * @throws AreaLinkTooLargeError when even the coarsest step does not fit
 * @throws AreaNoteTooLongError when the note is over `AREA_NOTE_MAX_LENGTH`
 * @throws ResultsEmailNotPlainError when the results email is not a plain address
 * @throws EffortFormUrlNotHttpsError when the effort form address is not https
 */
export function buildAreaLink(baseUrl: string, data: AreaLinkData): AreaLink {
  const encoder = new TextEncoder();
  let lastBytes = 0;
  for (const toleranceDegrees of SIMPLIFY_TOLERANCES_DEGREES) {
    const outline = simplified(data.outline, toleranceDegrees);
    const url = `${baseUrl}#${encodeAreaLink({ ...data, outline })}`;
    lastBytes = encoder.encode(url).length;
    if (lastBytes <= QR_MAX_BYTES_MEDIUM) {
      return { url, bytes: lastBytes, pointsIn: countPoints(data.outline), pointsKept: countPoints(outline), outline };
    }
  }
  throw new AreaLinkTooLargeError(lastBytes);
}

/**
 * @param fullLink the link `buildAreaLink` made for the same area, whose outline is stored under `outlineCode`
 * @returns the same link with the outline code in place of the outline
 * @throws as `encodeShortAreaLink` does
 */
export function buildShortAreaLink(baseUrl: string, fullLink: AreaLink, fields: AreaLinkFields, outlineCode: string): AreaLink {
  const url = `${baseUrl}#${encodeShortAreaLink(fields, outlineCode)}`;
  return { ...fullLink, url, bytes: new TextEncoder().encode(url).length };
}

import type { AudubonCircleResult } from '@birdspotter/birding-core/audubonCircles.ts';
import { isLatitude, isLongitude } from '@birdspotter/birding-core/coordinates.ts';
import { isRecord } from '@birdspotter/birding-core/http.ts';
import type { LngLat } from '@birdspotter/birding-core/nearby.ts';
import type { KeyValueStorage } from '@birdspotter/birding-core/storage.ts';
import { decodeAreaLink, type AreaLinkData } from '@birdspotter/cbc-manager/services/areaLink.ts';
import { areaName } from './areaName.ts';
import type { CountSession, SessionArea } from './countSession.ts';

export interface SavedArea {
  readonly kind: 'area';
  readonly key: string;
  readonly payload: string;
  readonly data: AreaLinkData;
}

/** A count circle found by search, as Audubon lists it. A missing field is null. */
export interface FoundCircle {
  readonly code: string;
  readonly name: string;
  readonly center: LngLat;
  readonly countDate: string | null;
}

/** A circle saved with no area in it, until an area link for the same circle takes its place. */
export interface SavedCircle {
  readonly kind: 'circle';
  readonly key: string;
  readonly circle: FoundCircle;
}

export type SavedEntry = SavedArea | SavedCircle;

export interface SavedAreas {
  /** Oldest load first. */
  readonly areas: readonly SavedEntry[];
  readonly activeKey: string | null;
}

export interface StoredAreasRead {
  readonly saved: SavedAreas;
  readonly unreadableCount: number;
  /** Circles stored with Audubon compiler fields, which must be written again without them. */
  readonly legacyCircleCount: number;
}

export const AREAS_STORAGE_KEY = 'cbc_scout_areas';
export const ACTIVE_AREA_STORAGE_KEY = 'cbc_scout_active_area';

export const NO_SAVED_AREAS: SavedAreas = { areas: [], activeKey: null };

const CIRCLE_CODE = /^[A-Z0-9]{2,8}$/;

export function savedAreaKey(data: Pick<AreaLinkData, 'circleCode' | 'areaCode'>): string {
  return `${data.circleCode.toUpperCase()}/${data.areaCode.toUpperCase()}`;
}

/** Never matches an area's key, which always holds a slash. */
export function savedCircleKey(circleCode: string): string {
  return circleCode.toUpperCase();
}

export function activeSavedArea(saved: SavedAreas): SavedEntry | null {
  return saved.areas.find((area) => area.key === saved.activeKey) ?? null;
}

export function entryCircleCode(entry: SavedEntry): string {
  return entry.kind === 'area' ? entry.data.circleCode : entry.circle.code;
}

export function entryCircleCenter(entry: SavedEntry): LngLat {
  return entry.kind === 'area' ? entry.data.circleCenter : entry.circle.center;
}

/** @returns the saved link data of the area the count started in, or null for a count with no area or one no longer saved */
export function countAreaData(
  session: Pick<CountSession, 'circleCode' | 'areaCode'>,
  entries: readonly SavedEntry[]
): AreaLinkData | null {
  const { circleCode, areaCode } = session;
  if (circleCode === null || areaCode === null) return null;
  const key = savedAreaKey({ circleCode, areaCode });
  const saved = entries.find((entry) => entry.key === key);
  return saved?.kind === 'area' ? saved.data : null;
}

/** The count records the circle code alone when it starts on a circle with no area. */
export function sessionAreaFor(entry: SavedEntry): SessionArea {
  if (entry.kind === 'circle') return { name: entry.circle.name, code: null, circleCode: entry.circle.code };
  return { name: areaName(entry.data), code: entry.data.areaCode, circleCode: entry.data.circleCode };
}

function isSameCircle(entry: SavedEntry, circleCode: string): boolean {
  return savedCircleKey(entryCircleCode(entry)) === savedCircleKey(circleCode);
}

/**
 * The area takes the place of a saved circle with the same code.
 * @returns the areas with this one added, or replacing its saved copy, and made active
 */
export function withArea(saved: SavedAreas, payload: string, data: AreaLinkData): SavedAreas {
  const key = savedAreaKey(data);
  const kept = saved.areas.filter(
    (entry) => entry.key !== key && !(entry.kind === 'circle' && isSameCircle(entry, data.circleCode))
  );
  return { areas: [...kept, { kind: 'area', key, payload, data }], activeKey: key };
}

/**
 * Saves an area without taking the active choice from another entry. The area takes the place of a found circle with
 * the same code, so a choice of that circle passes to the area.
 * @returns the areas with this one added, or replacing its saved copy
 */
export function withAreaKeepingChoice(saved: SavedAreas, payload: string, data: AreaLinkData): SavedAreas {
  const next = withArea(saved, payload, data);
  const isChoiceKept = next.areas.some((entry) => entry.key === saved.activeKey);
  return isChoiceKept ? { ...next, activeKey: saved.activeKey } : next;
}

/**
 * A circle that already has a saved area is not saved again: its latest area becomes active instead.
 * @returns the areas with this circle added, or replacing its saved copy, and made active
 */
export function withCircle(saved: SavedAreas, circle: FoundCircle): SavedAreas {
  const latestArea = saved.areas.filter((entry) => entry.kind === 'area' && isSameCircle(entry, circle.code)).at(-1);
  if (latestArea) return { ...saved, activeKey: latestArea.key };
  const key = savedCircleKey(circle.code);
  return {
    areas: [...saved.areas.filter((entry) => entry.key !== key), { kind: 'circle', key, circle }],
    activeKey: key,
  };
}

/** @returns the areas without this one; removing the active area makes the latest remaining one active */
export function withoutArea(saved: SavedAreas, key: string): SavedAreas {
  const areas = saved.areas.filter((area) => area.key !== key);
  const activeKey = saved.activeKey === key ? (areas.at(-1)?.key ?? null) : saved.activeKey;
  return { areas, activeKey };
}

export function withActiveArea(saved: SavedAreas, key: string): SavedAreas {
  return saved.areas.some((area) => area.key === key) ? { ...saved, activeKey: key } : saved;
}

function textOrNull(value: string | undefined): string | null {
  const text = value?.trim();
  return text ? text : null;
}

/** @returns the circle as it would be stored, or null when the store would refuse it on the next start */
export function foundCircleFrom(result: AudubonCircleResult): FoundCircle | null {
  return storedCircleOrNull({
    circle: {
      code: result.code,
      name: result.name,
      center: [result.lng, result.lat],
      countDate: textOrNull(result.countDate),
    },
  });
}

function isTextOrNull(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function isCenter(value: unknown): value is LngLat {
  return Array.isArray(value) && value.length === 2 && isLongitude(value[0]) && isLatitude(value[1]);
}

/**
 * Circles saved before leaders were shown live also hold `compilerName` and `compilerEmail`; they are dropped.
 * @returns the stored circle, or null when any field is missing or malformed
 */
export function storedCircleOrNull(value: unknown): FoundCircle | null {
  if (!isRecord(value) || !isRecord(value.circle)) return null;
  const { code, name, center, countDate } = value.circle;
  if (typeof code !== 'string' || !CIRCLE_CODE.test(code)) return null;
  if (typeof name !== 'string' || !name.trim() || !isCenter(center)) return null;
  if (!isTextOrNull(countDate)) return null;
  return { code, name, center: [center[0], center[1]], countDate };
}

function storedEntry(entry: SavedEntry): string | { readonly circle: FoundCircle } {
  return entry.kind === 'area' ? entry.payload : { circle: entry.circle };
}

function readStoredList(storage: KeyValueStorage): { stored: unknown[]; isCorrupt: boolean } {
  const text = storage.getItem(AREAS_STORAGE_KEY);
  if (text === null) return { stored: [], isCorrupt: false };
  try {
    const parsed: unknown = JSON.parse(text);
    return Array.isArray(parsed) ? { stored: parsed, isCorrupt: false } : { stored: [], isCorrupt: true };
  } catch {
    return { stored: [], isCorrupt: true };
  }
}

function decodedOrNull(payload: string): AreaLinkData | null {
  try {
    return decodeAreaLink(payload);
  } catch {
    return null;
  }
}

function withStoredEntry(saved: SavedAreas, stored: unknown): SavedAreas | null {
  if (typeof stored === 'string') {
    const data = decodedOrNull(stored);
    return data && withArea(saved, stored, data);
  }
  const circle = storedCircleOrNull(stored);
  return circle && withCircle(saved, circle);
}

function hasCompilerFields(stored: unknown): boolean {
  return isRecord(stored) && isRecord(stored.circle) && ('compilerName' in stored.circle || 'compilerEmail' in stored.circle);
}

/**
 * Areas are stored as link payloads and circles as objects, in one list in load order. Saved payloads are decoded
 * again so a stored area passes the same checks as a fresh link.
 */
export function readSavedAreas(storage: KeyValueStorage): StoredAreasRead {
  const { stored, isCorrupt } = readStoredList(storage);
  let saved = NO_SAVED_AREAS;
  let unreadableCount = isCorrupt ? 1 : 0;
  let legacyCircleCount = 0;
  for (const value of stored) {
    const next = withStoredEntry(saved, value);
    if (next) saved = next;
    else unreadableCount += 1;
    if (hasCompilerFields(value)) legacyCircleCount += 1;
  }
  const storedActiveKey = storage.getItem(ACTIVE_AREA_STORAGE_KEY);
  const activeKey = saved.areas.some((area) => area.key === storedActiveKey)
    ? storedActiveKey
    : (saved.areas.at(-1)?.key ?? null);
  return { saved: { ...saved, activeKey }, unreadableCount, legacyCircleCount };
}

/** @returns false when the browser blocks or fills storage */
export function writeSavedAreas(storage: KeyValueStorage, saved: SavedAreas): boolean {
  try {
    storage.setItem(AREAS_STORAGE_KEY, JSON.stringify(saved.areas.map(storedEntry)));
    if (saved.activeKey === null) storage.removeItem(ACTIVE_AREA_STORAGE_KEY);
    else storage.setItem(ACTIVE_AREA_STORAGE_KEY, saved.activeKey);
    return true;
  } catch {
    return false;
  }
}

// Builds count area outlines from saved road lines, checks that they tile the circle, and writes the import file.
// Run from the repo root:
//   node .agents/skills/circle-maps-from-images/scripts/area-maps.ts fetch '<Overpass QL query>' --out <road.json>
//   node .agents/skills/circle-maps-from-images/scripts/area-maps.ts outline <plan.json> --center <lat,lng> --out <area.geojson>
//   node .agents/skills/circle-maps-from-images/scripts/area-maps.ts check <area.geojson ...> --center <lat,lng> --out <import.geojson> [--spacing <meters>]
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import {
  AreaMapsInputError,
  areaFeature,
  buildOutline,
  checkTiling,
  fetchOverpass,
  importFile,
  HEADINGS,
  joinRoad,
  keepHeading,
  parseCenter,
  readAreaFile,
  readRoadLines,
  type Heading,
  type Position,
  type Side,
} from './areaMaps.ts';

const USAGE =
  'usage: area-maps.ts fetch <query> --out <file> | outline <plan.json> --center <lat,lng> --out <file> | check <area.geojson ...> --center <lat,lng> --out <file>';
const DEFAULT_SPACING_METERS = 100;

function readJson(file: string): unknown {
  return JSON.parse(readFileSync(file, 'utf8'));
}

function writeJson(file: string, value: unknown): void {
  writeFileSync(file, `${JSON.stringify(value, null, 1)}\n`);
}

function nearPoint(value: unknown, source: string): Position | undefined {
  if (value === undefined) return undefined;
  const isPair = Array.isArray(value) && value.length === 2 && value.every((n) => typeof n === 'number');
  if (!isPair) throw new AreaMapsInputError(source, '"near" must be [lng, lat]');
  return [value[0], value[1]];
}

function headingOf(value: unknown, source: string): Heading | undefined {
  if (value === undefined) return undefined;
  const heading = HEADINGS.find((name) => name === value);
  if (heading === undefined) throw new AreaMapsInputError(source, `"direction" must be one of ${HEADINGS.join(', ')}`);
  return heading;
}

/**
 * A plan names the area and lists its sides in order around it:
 * `{ "label", "road": "<file>" or ["<file>", ...], "direction"?, "near"? }` or `{ "label", "circle": true, "near"?, "arc"? }`.
 * `"arc": "long"` takes the long way around the circle, for an area that holds more than half its edge.
 * Several road files join into one line, such as a road and a drawn extension that starts at its last point.
 */
function sidesFromPlan(plan: Record<string, unknown>, planFile: string): Side[] {
  if (!Array.isArray(plan.sides)) throw new AreaMapsInputError(planFile, '"sides" must be a list');
  return plan.sides.map((side: unknown) => {
    const isSide = typeof side === 'object' && side !== null && typeof (side as { label?: unknown }).label === 'string';
    if (!isSide) throw new AreaMapsInputError(planFile, 'each side needs a "label"');
    const { label, road, circle, near, direction, arc } = side as {
      label: string;
      road?: unknown;
      circle?: unknown;
      near?: unknown;
      direction?: unknown;
      arc?: unknown;
    };
    const nearAt = nearPoint(near, `${planFile} ${label}`);
    if (arc !== undefined && arc !== 'long') throw new AreaMapsInputError(planFile, `${label}: "arc" can only be "long"`);
    if (circle === true) return { label, kind: 'circle', near: nearAt, isLongArc: arc === 'long' };
    const roadFiles = typeof road === 'string' ? [road] : road;
    const isFileList = Array.isArray(roadFiles) && roadFiles.length > 0 && roadFiles.every((file) => typeof file === 'string');
    if (!isFileList) throw new AreaMapsInputError(planFile, `${label} needs "road" (a file or list of files) or "circle": true`);
    const heading = headingOf(direction, `${planFile} ${label}`);
    const ways = roadFiles.flatMap((file: string) => {
      const roadFile = resolve(dirname(planFile), file);
      return readRoadLines(readJson(roadFile), roadFile);
    });
    const kept = heading === undefined ? ways : keepHeading(ways, heading);
    if (kept.length === 0) throw new AreaMapsInputError(planFile, `${label}: no ways head ${heading}`);
    const pieces = joinRoad(label, kept.map((way) => way.line));
    return { label, kind: 'line', pieces, near: nearAt };
  });
}

/** Saves the answer and prints a one-line summary, so the agent checks the ways without reading the file. */
async function fetchRoad(query: string, out: string): Promise<void> {
  const answer = await fetchOverpass(query);
  const ways = readRoadLines(answer, out);
  writeJson(out, answer);
  const points = ways.flatMap((way) => way.line);
  const lngs = points.map(([lng]) => lng);
  const lats = points.map(([, lat]) => lat);
  console.log(
    `area-maps: wrote ${ways.length} ways (${ways.filter((way) => way.isOneWay).length} one-way) to ${out}, ` +
      `spanning lat ${Math.min(...lats)} to ${Math.max(...lats)}, lng ${Math.min(...lngs)} to ${Math.max(...lngs)}`
  );
}

function outline(planFile: string, center: string, out: string): void {
  const plan = readJson(planFile);
  if (typeof plan !== 'object' || plan === null || typeof (plan as { name?: unknown }).name !== 'string') {
    throw new AreaMapsInputError(planFile, 'a plan needs "name" and "sides"');
  }
  const record = plan as Record<string, unknown>;
  const area = buildOutline(record.name as string, sidesFromPlan(record, planFile), parseCenter(center));
  writeJson(out, areaFeature(area));
  console.log(`area-maps: wrote ${area.name} (${area.ring.length} points) to ${out}`);
}

function check(areaFiles: readonly string[], center: string, out: string, spacing: string | undefined): void {
  const spacingMeters = spacing === undefined ? DEFAULT_SPACING_METERS : Number(spacing);
  if (!(spacingMeters >= 10)) throw new AreaMapsInputError('--spacing', 'must be a number of meters, 10 or more');
  const circleCenter = parseCenter(center);
  const areas = areaFiles.map((file) => readAreaFile(readJson(file), file));
  writeJson(out, importFile(areas, circleCenter));
  const report = checkTiling(areas, circleCenter, spacingMeters);
  console.log(JSON.stringify(report, null, 1));
  console.error(`area-maps: wrote ${areas.length} areas and the circle to ${out}`);
}

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { center: { type: 'string' }, out: { type: 'string' }, spacing: { type: 'string' } },
});
const [command, ...files] = positionals;
const { center, out } = values;
try {
  if (command === 'fetch' && files.length === 1 && out !== undefined) await fetchRoad(files[0], out);
  else if (command === 'outline' && files.length === 1 && center !== undefined && out !== undefined) outline(files[0], center, out);
  else if (command === 'check' && files.length > 0 && center !== undefined && out !== undefined) check(files, center, out, values.spacing);
  else {
    console.error(`area-maps: ${USAGE}`);
    process.exit(2);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}

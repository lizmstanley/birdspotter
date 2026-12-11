import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
// PNG color types 0 (gray) and 2 (RGB) have no alpha channel.
const OPAQUE_COLOR_TYPES = new Set([0, 2]);

export interface PngHeader {
  readonly width: number;
  readonly height: number;
  readonly colorType: number;
  readonly hasTransparencyChunk: boolean;
}

export function readPngHeader(path: string): PngHeader {
  const bytes = readFileSync(path);
  assert.ok(bytes.subarray(0, 8).equals(PNG_SIGNATURE), `${path} is not a PNG`);
  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
    colorType: bytes[25],
    // The PNG format puts tRNS before the image data, where any four compressed bytes could spell it.
    hasTransparencyChunk: bytes.subarray(0, bytes.indexOf('IDAT')).includes('tRNS'),
  };
}

export function isOpaque(png: PngHeader): boolean {
  return OPAQUE_COLOR_TYPES.has(png.colorType) && !png.hasTransparencyChunk;
}

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { literalTokenDeclarations } from '@birdspotter/birding-core/testing/styleTokens.ts';

test('birdspotter.css sets sizes, weights, and spacing only from the birding.css tokens', () => {
  assert.deepEqual(literalTokenDeclarations(readFileSync(join(import.meta.dirname, 'birdspotter.css'), 'utf8')), []);
});

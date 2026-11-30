import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  contrastRatio,
  darkMapContrast,
  mapDarkFilterSelectors,
  readDarkRules,
  readLightRules,
  readPalettes,
  resolveColor,
} from './testing/colorScheme.ts';

const BIRDING_CSS = join(import.meta.dirname, 'birding.css');
const AA_TEXT = 4.5;
const AA_GRAPHIC = 3;

const TEXT_PAIRS: readonly (readonly [string, string])[] = [
  ['--birding-text', '--birding-bg'],
  ['--birding-text', '--birding-surface'],
  ['--birding-text', '--birding-tab-bg'],
  ['--birding-muted', '--birding-bg'],
  ['--birding-muted', '--birding-surface'],
  ['--birding-accent', '--birding-bg'],
  ['--birding-accent', '--birding-surface'],
  ['--birding-error-text', '--birding-bg'],
  ['--birding-error-text', '--birding-surface'],
  ['--birding-text', '--birding-divider'],
  ['--birding-error-text', '--birding-error-bg'],
  ['--birding-success-text', '--birding-success-bg'],
  ['--birding-notable-text', '--birding-notable-bg'],
  ['--birding-text', '--birding-notable-row-bg'],
  ['--birding-muted', '--birding-notable-row-bg'],
  ['--birding-accent', '--birding-notable-row-bg'],
  ['--birding-text', '--birding-confirmed-row-bg'],
  ['--birding-muted', '--birding-confirmed-row-bg'],
  ['--birding-confirmed-accent', '--birding-confirmed-row-bg'],
  ['#ffffff', '#b45309'],
];

for (const [look, palette] of Object.entries(readPalettes(BIRDING_CSS))) {
  test(`birding.css text meets WCAG AA in the ${look} look`, () => {
    for (const [text, background] of TEXT_PAIRS) {
      const ratio = contrastRatio(resolveColor(palette, text), resolveColor(palette, background));
      assert.ok(ratio >= AA_TEXT, `${text} on ${background}: ${ratio.toFixed(2)}`);
    }
  });

  test(`a button's border stands out on the page, the surface, and the install banner in the ${look} look`, () => {
    for (const background of ['--birding-bg', '--birding-surface', '--birding-success-bg']) {
      const ratio = contrastRatio(resolveColor(palette, '--birding-control-border'), resolveColor(palette, background));
      assert.ok(ratio >= AA_GRAPHIC, `--birding-control-border on ${background}: ${ratio.toFixed(2)}`);
    }
  });
}

const MAP_PARTS = ['.maplibregl-canvas', '.maplibregl-ctrl', '.maplibregl-popup', '.birding-on-map'];
const filteredParts = (look: string) =>
  MAP_PARTS.map((part) => `.birding-map-frame[data-map-look='${look}'] ${part}`).sort();

test('the map and what sits on it keep the light colors on a dark phone', () => {
  assert.match(readLightRules(BIRDING_CSS), /:root,\s*\.birding-map-frame\s*\{\s*--birding-bg:/);
});

test('a dark map, and a phone-matching map in the dark look, invert the map and what sits on it', () => {
  assert.deepEqual(mapDarkFilterSelectors(readLightRules(BIRDING_CSS)), filteredParts('dark'));
  assert.deepEqual(mapDarkFilterSelectors(readDarkRules(BIRDING_CSS)), filteredParts('system'));
});

// The popup text, on the light colors the map keeps, as the filter shows it on a dark map.
const POPUP_PAIRS: readonly (readonly [string, string])[] = [
  ['--birding-text', '--birding-surface'],
  ['--birding-muted', '--birding-surface'],
  ['--birding-accent', '--birding-surface'],
  ['--birding-success-text', '--birding-success-bg'],
  ['--birding-notable-text', '--birding-notable-bg'],
];

test('popup text on a dark map meets WCAG AA', () => {
  const { light } = readPalettes(BIRDING_CSS);
  for (const [text, background] of POPUP_PAIRS) {
    const ratio = darkMapContrast(resolveColor(light, text), resolveColor(light, background));
    assert.ok(ratio >= AA_TEXT, `${text} on ${background}: ${ratio.toFixed(2)}`);
  }
});

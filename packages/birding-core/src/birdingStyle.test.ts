import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { readDarkRules, readLightRules } from './testing/colorScheme.ts';
import { literalTokenDeclarations, motionOutsideNoPreference } from './testing/styleTokens.ts';

const BIRDING_CSS = join(import.meta.dirname, 'birding.css');

test('literalTokenDeclarations finds literal sizes, weights, and spacing', () => {
  const css = `
    .a { font-size: 0.9rem; font-weight: 600; padding: 0 6px; margin-left: 2px; row-gap: 4px; }
    .b { padding: 0; margin: 0 auto; gap: var(--birding-space-2); font-size: inherit; }
    .c { padding-right: calc(44px + var(--birding-space-2)); padding: env(safe-area-inset-top) 0; }
    .d { --birding-space-1: 4px; /* margin: 8px; */ width: 8px; top: 6px; }
    .e { margin: var(--birding-space-2) 12px; padding-block: calc((44px - 2lh) / 2); padding: min(4px, var(--birding-space-2)); }
    .f { padding: calc(13px); gap: var(--birding-space-2, 13px); font: 700 1.5rem/1 serif; grid-gap: 6px; font: inherit; }
    .g { font-weight: bold; font-size: larger; padding: env(safe-area-inset-top, 13px); margin: var(--pad); }
    .h { padding: calc((44px - 1lh) / 2) 0 0 calc(44px + var(--birding-space-1)); margin: calc(44px / 2) calc(13px); }
  `;

  assert.deepEqual(literalTokenDeclarations(css), [
    'font-size: 0.9rem',
    'font-weight: 600',
    'padding: 0 6px',
    'margin-left: 2px',
    'row-gap: 4px',
    'margin: var(--birding-space-2) 12px',
    'padding: min(4px, var(--birding-space-2))',
    'padding: calc(13px)',
    'gap: var(--birding-space-2, 13px)',
    'font: 700 1.5rem/1 serif',
    'grid-gap: 6px',
    'font-weight: bold',
    'font-size: larger',
    'padding: env(safe-area-inset-top, 13px)',
    'margin: var(--pad)',
    'margin: calc(44px / 2) calc(13px)',
  ]);
});

test('birding.css sets sizes, weights, and spacing only from its tokens', () => {
  assert.deepEqual(literalTokenDeclarations(readFileSync(BIRDING_CSS, 'utf8')), []);
});

test('motionOutsideNoPreference finds motion people who ask for less would still see', () => {
  const css = `
    .a { transition: color 1s; animation-duration: 1s; }
    /* .b { transition: none; } */
    @media (prefers-reduced-motion: no-preference) {
      .c { transition: color 1s; }
      @keyframes spin { from { opacity: 0; } }
      .d { animation: spin 1s; }
    }
    @media (prefers-reduced-motion: reduce) { .e { transition-duration: 1s; } }
    .f { --transition: 1s; will-change: transform; }
    @media (prefers-reduced-motion: no-preference) and (min-width: 600px) { .g { transition: color 1s; } }
    @media (prefers-reduced-motion: no-preference), (min-width: 600px) { .h { animation-name: spin; } }
    @media (prefers-reduced-motion: no-preference) and (hover: none), (min-width: 600px) { .i { transition: none; } }
  `;

  assert.deepEqual(motionOutsideNoPreference(css), [
    'transition: color 1s',
    'animation-duration: 1s',
    'transition-duration: 1s',
    'animation-name: spin',
    'transition: none',
  ]);
});

test('motionOutsideNoPreference rejects an unclosed no-preference block', () => {
  assert.throws(() => motionOutsideNoPreference('@media (prefers-reduced-motion: no-preference) { .a { color: red; }'), {
    name: 'UnclosedMotionBlockError',
  });
});

test('birding.css moves only when people have not asked for less motion', () => {
  assert.deepEqual(motionOutsideNoPreference(readFileSync(BIRDING_CSS, 'utf8')), []);
});

test('birding.css tokens hold the scale in both looks', () => {
  const tokensIn = (css: string) =>
    Object.fromEntries(
      [...css.matchAll(/(--birding-(?:font-size|font-weight|space)-[\w-]+)\s*:\s*([^;]+);/g)].map(([, name, value]) => [
        name,
        value.trim(),
      ]),
    );
  const tokens = tokensIn(readLightRules(BIRDING_CSS));

  assert.deepEqual(tokensIn(readDarkRules(BIRDING_CSS)), {});
  assert.deepEqual(tokens, {
    '--birding-font-size-caption': '0.7rem',
    '--birding-font-size-small': '0.85rem',
    '--birding-font-size-body': '1rem',
    '--birding-font-size-heading': '1.1rem',
    '--birding-font-size-large': '1.4rem',
    '--birding-font-weight-regular': '400',
    '--birding-font-weight-strong': '600',
    '--birding-space-1': '4px',
    '--birding-space-2': '8px',
    '--birding-space-3': '12px',
    '--birding-space-4': '16px',
    '--birding-space-5': '24px',
  });
});

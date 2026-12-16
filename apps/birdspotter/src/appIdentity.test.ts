import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BIRDSPOTTER_CREDITS } from './appIdentity.ts';

test("About credits eBird, iNaturalist, the map, and the place search, and no circle data Birdspotter never shows", () => {
  assert.deepEqual(
    BIRDSPOTTER_CREDITS.map((credit) => credit.source),
    ['ebird', 'inaturalist', 'map', 'place-search']
  );
});

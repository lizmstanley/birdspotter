import { test } from 'node:test';
import assert from 'node:assert/strict';
import { InatBusyError, InatRequestError } from '@birdspotter/birding-core/errors.ts';
import type { InatList } from '@birdspotter/birding-core/inaturalist.ts';
import { inatStatusText } from './useEbirdData.ts';

const LIST: InatList = { sightings: [], isCut: false, fetchedAt: 0, isNoSignalCopy: false };

test('inatStatusText counts the species loaded', () => {
  assert.equal(inatStatusText({ list: LIST, error: null }, 12), 'iNaturalist: 12 species.');
});

test('inatStatusText says when iNaturalist matched more observations than one request returns', () => {
  assert.equal(
    inatStatusText({ list: { ...LIST, isCut: true }, error: null }, 40),
    'iNaturalist: 40 species, from the latest 200 observations.'
  );
});

test('inatStatusText asks to load again once the pause iNaturalist asked for ends', () => {
  const retryAt = new Date(2026, 11, 16, 9, 47).getTime();
  assert.match(
    inatStatusText({ list: null, error: new InatBusyError(retryAt) }, 0),
    /^iNaturalist sightings did not load: iNaturalist asked apps to slow down\. Load again after 9:47\sAM\.$/
  );
});

test('inatStatusText names the failed request', () => {
  assert.equal(
    inatStatusText({ list: null, error: new InatRequestError(503) }, 0),
    'iNaturalist sightings did not load: inaturalist: the observations request failed. (HTTP 503)'
  );
});

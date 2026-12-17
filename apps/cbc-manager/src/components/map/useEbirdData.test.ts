import { test } from 'node:test';
import assert from 'node:assert/strict';
import { InatBusyError, InatRequestError } from '@birdspotter/birding-core/errors.ts';
import type { InatList } from '@birdspotter/birding-core/inaturalist.ts';
import { NO_KEY_TEXT, inatStatusText, loadSightings, type SightingsFetchers, type SightingsPlace } from './useEbirdData.ts';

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

const PLACE: SightingsPlace = { circleCode: 'TEST', lat: 44.8, lng: -93.3, radiusMiles: 7.5 };

/** Fake requests that record which source was asked. */
function fakeFetchers(inat: () => Promise<InatList> = () => Promise.resolve({ ...LIST, fetchedAt: 2000 })) {
  const asked: string[] = [];
  const fetchers: SightingsFetchers = {
    hotspots: () => {
      asked.push('hotspots');
      return Promise.resolve({ items: [], fetchedAt: 1000, isNoSignalCopy: false });
    },
    recent: () => {
      asked.push('recent');
      return Promise.resolve({ items: [], fetchedAt: 1500, isNoSignalCopy: false });
    },
    notable: () => {
      asked.push('notable');
      return Promise.resolve({ items: [], fetchedAt: 1200, isNoSignalCopy: false });
    },
    inat: () => {
      asked.push('inat');
      return inat();
    },
  };
  return { asked, fetchers };
}

test('loadSightings with no eBird key asks only iNaturalist and says a key adds eBird data', async () => {
  const { asked, fetchers } = fakeFetchers();
  const loaded = await loadSightings('', PLACE, 7, fetchers);
  assert.deepEqual(asked, ['inat']);
  assert.equal(loaded.ebird, null);
  assert.equal(loaded.inatFetchedAt, 2000);
  assert.ok(loaded.status.startsWith('iNaturalist: 0 species.'));
  assert.ok(loaded.status.includes(NO_KEY_TEXT));
});

test('loadSightings with no eBird key still says a key adds eBird data when iNaturalist fails', async () => {
  const { fetchers } = fakeFetchers(() => Promise.reject(new InatRequestError(503)));
  const loaded = await loadSightings('', PLACE, 7, fetchers);
  assert.equal(loaded.ebird, null);
  assert.equal(loaded.inatFetchedAt, null);
  assert.equal(
    loaded.status,
    `iNaturalist sightings did not load: inaturalist: the observations request failed. (HTTP 503) ${NO_KEY_TEXT}`
  );
});

test('loadSightings with an eBird key asks eBird and iNaturalist', async () => {
  const { asked, fetchers } = fakeFetchers();
  const loaded = await loadSightings('key', PLACE, 7, fetchers);
  assert.deepEqual([...asked].sort(), ['hotspots', 'inat', 'notable', 'recent']);
  assert.deepEqual(loaded.ebird, { hotspots: [], sightings: [], notableSightings: [], fetchedAt: 1000 });
  assert.equal(loaded.inatFetchedAt, 2000);
  assert.ok(loaded.status.startsWith('Found 0 hotspots, 0 notable species, and 0 other recent species inside TEST.'));
  assert.ok(!loaded.status.includes(NO_KEY_TEXT));
});

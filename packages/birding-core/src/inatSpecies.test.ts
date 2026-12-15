import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { InatSighting } from './inaturalist.ts';
import { ebirdCodesByName, inatRows, latestOfEachSpecies, withInatChoices, withSpeciesCodes } from './inatSpecies.ts';

function inat(id: number, sciName: string, comName: string, obsDt: string, lat = 44.95): InatSighting {
  return { id, sciName, comName, locName: 'Somewhere', obsDt, observer: 'made_up_birder', licenseCode: null, lat, lng: -93.25 };
}

const CODES = ebirdCodesByName([
  { speciesCode: 'bkcchi', sciName: 'Poecile atricapillus' },
  { speciesCode: 'slcjun', sciName: 'Junco hyemalis hyemalis/carolinensis' },
  { speciesCode: 'daejun', sciName: 'Junco hyemalis' },
]);

test('an iNaturalist species takes the eBird code of the same scientific name, case and subspecies aside', () => {
  const items = withSpeciesCodes(
    [inat(1, 'poecile atricapillus', 'Black-capped Chickadee', '2026-12-14'), inat(2, 'Junco hyemalis', 'Dark-eyed Junco', '2026-12-14')],
    CODES
  );

  assert.deepEqual(items.map((item) => item.speciesCode), ['bkcchi', 'slcjun']);
});

test('an iNaturalist species no eBird report names gets a code of its own', () => {
  const [item] = withSpeciesCodes([inat(3, 'Strix varia', 'Barred Owl', '2026-12-14')], CODES);

  assert.equal(item.speciesCode, 'inat:strix varia');
});

test('the species choices add each iNaturalist-only species once, by name, and keep eBird species as they are', () => {
  const items = withSpeciesCodes(
    [
      inat(1, 'Poecile atricapillus', 'Chickadee as iNaturalist names it', '2026-12-14'),
      inat(3, 'Strix varia', 'Barred Owl', '2026-12-14'),
      inat(4, 'Strix varia', 'Barred Owl', '2026-12-13'),
    ],
    CODES
  );

  assert.deepEqual(withInatChoices([{ speciesCode: 'bkcchi', comName: 'Black-capped Chickadee' }], items), [
    { speciesCode: 'inat:strix varia', comName: 'Barred Owl' },
    { speciesCode: 'bkcchi', comName: 'Black-capped Chickadee' },
  ]);
});

test('each species keeps only its latest sighting, a subspecies counting as its species', () => {
  const latest = latestOfEachSpecies([
    inat(1, 'Junco hyemalis', 'Dark-eyed Junco', '2026-12-13 08:00'),
    inat(2, 'Junco hyemalis hyemalis', 'Slate-colored Junco', '2026-12-14 08:00'),
    inat(3, 'Strix varia', 'Barred Owl', '2026-12-12'),
  ]);

  assert.deepEqual(latest.map((sighting) => sighting.id), [2, 3]);
});

test('the rows show only a picked species, in the region first, nearest first by distance', () => {
  const items = withSpeciesCodes(
    [
      inat(1, 'Strix varia', 'Barred Owl', '2026-12-14', 45.2),
      inat(2, 'Poecile atricapillus', 'Black-capped Chickadee', '2026-12-14', 44.96),
      inat(3, 'Cardinalis cardinalis', 'Northern Cardinal', '2026-12-14', 45.0),
    ],
    CODES
  );
  const isInRegion = (place: { lat: number }) => place.lat > 44.99;

  const all = inatRows(items, [-93.25, 44.95], isInRegion, 'distance', null);
  const picked = inatRows(items, [-93.25, 44.95], isInRegion, 'distance', 'bkcchi');

  assert.deepEqual(all.map((row) => row.item.id), [3, 1, 2]);
  assert.deepEqual(picked.map((row) => row.item.id), [2]);
});

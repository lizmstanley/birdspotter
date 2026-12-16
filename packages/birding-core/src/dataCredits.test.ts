import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CBC_DATA_CREDIT } from './audubonCircles.ts';
import { EBIRD_CREDIT, MAP_CREDIT, creditText, creditUrls } from './dataCredits.ts';

test('the eBird credit reads "Data from eBird.org" and links to eBird.org', () => {
  assert.equal(creditText(EBIRD_CREDIT), 'Data from eBird.org.');
  assert.deepEqual(creditUrls(EBIRD_CREDIT), ['https://ebird.org']);
});

test("the CBC credit holds Audubon's required line word for word and links Audubon and the Christmas Bird Count", () => {
  assert.ok(
    creditText(CBC_DATA_CREDIT).startsWith(
      'CBC data assets are provided by the National Audubon Society and through the generous efforts of Birds Canada and countless volunteers across the Western Hemisphere.'
    )
  );
  assert.deepEqual(creditUrls(CBC_DATA_CREDIT), [
    'https://www.audubon.org',
    'https://www.birdscanada.org',
    'https://www.christmasbirdcount.org',
  ]);
});

test('the map credit names OpenStreetMap contributors, linked to their copyright page, and OpenFreeMap', () => {
  assert.match(creditText(MAP_CREDIT), /OpenStreetMap contributors.*OpenFreeMap/);
  assert.deepEqual(creditUrls(MAP_CREDIT), ['https://www.openstreetmap.org/copyright', 'https://openfreemap.org']);
});

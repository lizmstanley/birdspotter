import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PlaceSearchRequestError, UnexpectedResponseError } from '@birdspotter/birding-core/errors.ts';
import type { FoundPlace } from '@birdspotter/birding-core/placeSearch.ts';
import {
  NO_SIGNAL_PLACE_MESSAGE,
  noPlacesMessage,
  PLACE_SEARCH_GAP_MS,
  placeBounds,
  placeLabel,
  placeLngLat,
  placeSearchFailedMessage,
  placeSearchWaitMs,
  UNANSWERED_PLACE_MESSAGE,
  UNREADABLE_PLACE_MESSAGE,
} from './placeSearch.ts';

const ISABELLA: FoundPlace = {
  name: 'Isabella, Lake County',
  shortName: 'Isabella',
  state: 'Minnesota',
  country: 'United States',
  lat: 47.61861,
  lng: -91.3564,
};

test('a picked place becomes the chosen place as longitude then latitude', () => {
  assert.deepEqual(placeLngLat(ISABELLA), [-91.3564, 47.61861]);
});

test('a place shows its state after its name', () => {
  assert.equal(placeLabel(ISABELLA), 'Isabella, Lake County, Minnesota');
});

test('a place with no state shows its country', () => {
  assert.equal(placeLabel({ ...ISABELLA, name: 'Mykines, Faroe Islands', shortName: 'Mykines', state: null, country: 'Denmark' }), 'Mykines, Faroe Islands, Denmark');
});

test('a place whose name already holds its state shows it once', () => {
  assert.equal(placeLabel({ ...ISABELLA, name: 'Minnesota, United States', shortName: 'Minnesota' }), 'Minnesota, United States');
});

test('a place with no state or country shows its name alone', () => {
  assert.equal(placeLabel({ ...ISABELLA, state: null, country: null }), 'Isabella, Lake County');
});

test('two addresses on same-named streets in one state show their towns', () => {
  const street = { name: '100, Main Street', state: 'Minnesota', country: 'United States' };
  const labels = [
    placeLabel({ ...street, shortName: 'Duluth', lat: 46.78, lng: -92.1 }),
    placeLabel({ ...street, shortName: 'Ely', lat: 47.9, lng: -91.87 }),
  ];
  assert.deepEqual(labels, ['100, Main Street, Duluth, Minnesota', '100, Main Street, Ely, Minnesota']);
});

test('the first search goes out at once', () => {
  assert.equal(placeSearchWaitMs(null, 5_000), 0);
});

test('a search right after another waits out the rest of the gap', () => {
  assert.equal(placeSearchWaitMs(5_000, 5_300), PLACE_SEARCH_GAP_MS - 300);
});

test('a search a full gap after the last goes out at once', () => {
  assert.equal(placeSearchWaitMs(5_000, 5_000 + PLACE_SEARCH_GAP_MS), 0);
});

test('the map fits the search radius around a place, wider in longitude away from the equator', () => {
  const bounds = placeBounds([-93.27, 60], 6.9);
  assert.ok(bounds);
  const [[west, south], [east, north]] = bounds;
  assert.ok(Math.abs(south - 59.9) < 1e-9 && Math.abs(north - 60.1) < 1e-9);
  assert.ok(Math.abs(west - -93.47) < 1e-9 && Math.abs(east - -93.07) < 1e-9);
});

test('a place whose radius runs past the map edge near a pole gets no box', () => {
  assert.equal(placeBounds([0, -90], 25), null);
  assert.equal(placeBounds([0, 84.9], 25), null);
});

test('no match names the trimmed search', () => {
  assert.equal(noPlacesMessage('  Xyzzy '), 'No place matched “Xyzzy”. Try a town, park, or address.');
});

for (const [why, error, isOnline, message] of [
  ['the phone has no signal', new TypeError('fetch failed'), false, NO_SIGNAL_PLACE_MESSAGE],
  ['the request fails with a signal', new TypeError('fetch failed'), true, UNANSWERED_PLACE_MESSAGE],
  ['the request times out', new DOMException('timed out', 'TimeoutError'), true, UNANSWERED_PLACE_MESSAGE],
  ['Nominatim answers with an error status', new PlaceSearchRequestError(503), true, UNANSWERED_PLACE_MESSAGE],
  ['the answer is in an unexpected shape', new UnexpectedResponseError('nominatim', 'search'), true, UNREADABLE_PLACE_MESSAGE],
] as const) {
  test(`a failed search says so when ${why}`, () => {
    assert.equal(placeSearchFailedMessage(error, isOnline), message);
  });
}

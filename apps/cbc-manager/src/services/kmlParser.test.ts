import { test } from 'node:test';
import assert from 'node:assert/strict';
import { zipSync } from 'fflate';
import { BoundaryFileTooLargeError, InvalidCoordinatesError } from './errors.ts';
import {
  KMZ_MAX_BYTES,
  KMZ_MAX_UNZIPPED_BYTES,
  computeCollectionCenter,
  parseGeoJsonText,
  parseKmlText,
  parseKmzBuffer,
  withoutCircleCenterPoints,
} from './kmlParser.ts';

const SQUARE = [
  [
    [-93.3, 44.8],
    [-93.2, 44.8],
    [-93.2, 44.9],
    [-93.3, 44.8],
  ],
];

function featureCollection(...features: unknown[]): string {
  return JSON.stringify({ type: 'FeatureCollection', features });
}

function feature(name: string, type: string, coordinates: unknown) {
  return { type: 'Feature', properties: { name }, geometry: { type, coordinates } };
}

test('lines and polygons on the globe keep their coordinates', () => {
  const parsed = parseGeoJsonText(
    featureCollection(
      feature('Area 1', 'Polygon', SQUARE),
      feature('Area 2', 'MultiPolygon', [SQUARE]),
      feature('Area 3', 'LineString', [
        [-93.3, 44.8, 250],
        [-93.2, 44.9, 250],
      ])
    )
  );

  assert.deepEqual(
    parsed.map((b) => [b.code, b.geometry.type, b.geometry.coordinates]),
    [
      ['1', 'Polygon', SQUARE],
      ['2', 'MultiPolygon', [SQUARE]],
      [
        '3',
        'LineString',
        [
          [-93.3, 44.8, 250],
          [-93.2, 44.9, 250],
        ],
      ],
    ]
  );
});

test('a whole-circle outline named by its size does not take the code of area 15', () => {
  const parsed = parseGeoJsonText(
    featureCollection(
      feature('15 - West', 'Polygon', SQUARE),
      feature('15-mile circle', 'Polygon', SQUARE),
      feature('15 mile circle', 'Polygon', SQUARE)
    )
  );

  assert.deepEqual(
    parsed.map((b) => [b.code, b.isOuterCircle]),
    [
      ['15', false],
      ['15-mile circle', true],
      ['15 mile circle', true],
    ]
  );
});

test('points and unknown geometry types are skipped', () => {
  const parsed = parseGeoJsonText(
    featureCollection(feature('Parking', 'Point', [-93.3, 44.8]), feature('Odd', 'toString', SQUARE))
  );

  assert.deepEqual(parsed, []);
});

for (const [why, type, coordinates] of [
  ['a latitude above 90', 'Polygon', [[[-93.3, 94.8], [-93.2, 44.8], [-93.2, 44.9]]]],
  ['a longitude below -180', 'LineString', [[-193.3, 44.8], [-93.2, 44.9]]],
  ['a coordinate given as text', 'LineString', [['-93.3', '44.8'], [-93.2, 44.9]]],
  ['a position with one number', 'MultiPolygon', [[[[-93.3], [-93.2, 44.8], [-93.2, 44.9]]]]],
  ['rings that are not lists', 'Polygon', 'oops'],
] as const) {
  test(`a boundary with ${why} is rejected with its name`, () => {
    assert.throws(
      () => parseGeoJsonText(featureCollection(feature('Area 7', type, coordinates))),
      (err) => err instanceof InvalidCoordinatesError && err.featureName === 'Area 7'
    );
  });
}

test('a .kmz archive over the size limit is rejected before unzipping', () => {
  assert.throws(
    () => parseKmzBuffer(new ArrayBuffer(KMZ_MAX_BYTES + 1)),
    (err) => err instanceof BoundaryFileTooLargeError && err.part === 'archive'
  );
});

function archive(files: Record<string, Uint8Array>): ArrayBuffer {
  const zipped = zipSync(files);
  return zipped.buffer.slice(zipped.byteOffset, zipped.byteOffset + zipped.byteLength) as ArrayBuffer;
}

test('a .kmz whose KML unzips past the limit is rejected', () => {
  const bomb = archive({ 'doc.kml': new Uint8Array(KMZ_MAX_UNZIPPED_BYTES + 1) });

  assert.throws(
    () => parseKmzBuffer(bomb),
    (err) => err instanceof BoundaryFileTooLargeError && err.part === 'unzipped' && err.sizeBytes > KMZ_MAX_UNZIPPED_BYTES
  );
});

test('large images in a .kmz do not count toward the unzipped limit', (t) => {
  const parsedTexts: string[] = [];
  // Node has no DOMParser; this stand-in records the KML text and finds no placemarks.
  Object.assign(globalThis, {
    DOMParser: class {
      parseFromString(text: string) {
        parsedTexts.push(text);
        return { querySelector: () => null, getElementsByTagName: () => [] };
      }
    },
  });
  t.after(() => Reflect.deleteProperty(globalThis, 'DOMParser'));
  const kml = '<kml><Document/></kml>';
  const kmz = archive({
    'doc.kml': new TextEncoder().encode(kml),
    'images/photo.png': new Uint8Array(KMZ_MAX_UNZIPPED_BYTES + 1),
  });

  assert.deepEqual(parseKmzBuffer(kmz), []);
  assert.deepEqual(parsedTexts, [kml]);
});

interface FakePlacemark {
  readonly name: string;
  readonly description?: string;
  readonly geometry: 'LineString' | 'Point';
  /** One entry per line or point in the placemark */
  readonly coordinates: string | readonly string[];
}

/** Node has no DOMParser; this stand-in parses to the given placemarks, each with lines or points. */
function fakeKmlDocument(placemarks: readonly FakePlacemark[]) {
  const text = (value: string) => [{ textContent: value }];
  const elements = placemarks.map(({ name, description = '', geometry, coordinates }) => {
    const matches = (selector: string) =>
      selector === `${geometry} coordinates` ? [coordinates].flat().map((value) => ({ textContent: value })) : [];
    return {
      getElementsByTagName: (tag: string) => {
        if (tag === 'name') return text(name);
        if (tag === 'description') return text(description);
        return [];
      },
      querySelector: (selector: string) => matches(selector)[0] ?? null,
      querySelectorAll: matches,
    };
  });
  return {
    querySelector: () => null,
    getElementsByTagName: (tag: string) => (tag === 'Placemark' ? elements : []),
  };
}

function useFakeKmlDocument(t: { after: (fn: () => void) => void }, placemarks: readonly FakePlacemark[]) {
  Object.assign(globalThis, {
    DOMParser: class {
      parseFromString() {
        return fakeKmlDocument(placemarks);
      }
    },
  });
  t.after(() => Reflect.deleteProperty(globalThis, 'DOMParser'));
}

function useFakeLineDocument(t: { after: (fn: () => void) => void }, name: string, coordinates: string) {
  useFakeKmlDocument(t, [{ name, geometry: 'LineString', coordinates }]);
}

test('a KML line on the globe keeps its longitude and latitude', (t) => {
  useFakeLineDocument(t, 'Area 4', '-93.3,44.8,0 -93.2,44.9,0');

  assert.deepEqual(
    parseKmlText('<kml/>').map((b) => b.geometry.coordinates),
    [
      [
        [-93.3, 44.8],
        [-93.2, 44.9],
      ],
    ]
  );
});

for (const [why, coordinates] of [
  ['a latitude above 90', '-93.3,94.8 -93.2,44.9'],
  ['a missing latitude', '-93.3, -93.2,44.9'],
  ['an empty trailing part', '-93.3,44.8, -93.2,44.9'],
  ['text where a number belongs', '-93.3,north -93.2,44.9'],
  ['more than three numbers', '-93.3,44.8,0,5 -93.2,44.9'],
] as const) {
  test(`a KML line with ${why} is rejected with its name`, (t) => {
    useFakeLineDocument(t, 'Area 4', coordinates);

    assert.throws(
      () => parseKmlText('<kml/>'),
      (err) => err instanceof InvalidCoordinatesError && err.featureName === 'Area 4'
    );
  });
}

test('KML points keep their name and position, keyed apart from area codes', (t) => {
  useFakeKmlDocument(t, [
    { name: 'Area 12', geometry: 'LineString', coordinates: '-93.3,44.8 -93.2,44.9' },
    { name: '12', geometry: 'Point', coordinates: '-93.25,44.85,0' },
    { name: '', geometry: 'Point', coordinates: '-93.21,44.81' },
  ]);

  assert.deepEqual(
    parseKmlText('<kml/>').map((b) => [b.code, b.name, b.geometry.type, b.geometry.coordinates]),
    [
      ['12', 'Area 12', 'LineString', [[-93.3, 44.8], [-93.2, 44.9]]],
      ['point:12', '12', 'Point', [-93.25, 44.85]],
      ['point:Point 3', 'Point 3', 'Point', [-93.21, 44.81]],
    ]
  );
});

test('a KML point with more than one position is skipped', (t) => {
  useFakeKmlDocument(t, [{ name: 'Pond', geometry: 'Point', coordinates: '-93.25,44.85 -93.2,44.9' }]);

  assert.deepEqual(parseKmlText('<kml/>'), []);
});

test('the circle center is computed from outlines only, not points', (t) => {
  useFakeKmlDocument(t, [
    { name: 'Area 1', geometry: 'LineString', coordinates: '-93.4,44.8 -93.2,45.0' },
    { name: 'Far Feeder', geometry: 'Point', coordinates: '-92.0,46.0' },
  ]);

  assert.deepEqual(computeCollectionCenter(parseKmlText('<kml/>')), [-93.3, 44.9]);
});

test('points marked as the center or next to it are dropped; other points and outlines stay', (t) => {
  const center: [number, number] = [-93.3, 44.9];
  useFakeKmlDocument(t, [
    { name: 'Area 1', geometry: 'LineString', coordinates: '-93.3,44.9 -93.2,45.0' },
    { name: 'Sample CBC', geometry: 'Point', coordinates: '-93.3005,44.9005' },
    { name: 'Center', description: ' Center_Pointe ', geometry: 'Point', coordinates: '-93.1,44.7' },
    { name: 'Lake Feeder', geometry: 'Point', coordinates: '-93.302,44.9' },
  ]);

  assert.deepEqual(
    withoutCircleCenterPoints(parseKmlText('<kml/>'), center).map((b) => b.name),
    ['Area 1', 'Lake Feeder']
  );
});

test('KML points with the same name, or in one placemark, each keep their own code', (t) => {
  useFakeKmlDocument(t, [
    { name: 'Feeder', geometry: 'Point', coordinates: '-93.25,44.85' },
    { name: 'Feeder', geometry: 'Point', coordinates: ['-93.26,44.86', '-93.27,44.87'] },
  ]);

  assert.deepEqual(
    parseKmlText('<kml/>').map((b) => [b.code, b.geometry.coordinates]),
    [
      ['point:Feeder', [-93.25, 44.85]],
      ['point:Feeder (2)', [-93.26, 44.86]],
      ['point:Feeder (3)', [-93.27, 44.87]],
    ]
  );
});

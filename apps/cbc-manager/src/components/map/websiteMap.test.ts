import { afterEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type * as MapLibre from 'maplibre-gl';
import {
  buildWebsiteMapConfig,
  buildWebsiteMapHtml,
  ebirdAsOfText,
  inatAsOfText,
  runWebsiteMap,
  websiteMapFileName,
  type WebsiteMapEbird,
  type WebsiteMapInat,
  type WebsiteMapInput,
} from './websiteMap.ts';

const APP_CREDIT_HTML =
  'Map made with <a href="https://lizstanley.com/birdspotter/cbc/manager/" target="_blank" rel="noopener">CBC Circle Manager</a>.';

const SQUARE = {
  type: 'Polygon' as const,
  coordinates: [
    [
      [-93.3, 44.8],
      [-93.2, 44.8],
      [-93.2, 44.9],
      [-93.3, 44.9],
      [-93.3, 44.8],
    ],
  ],
};

const INPUT: WebsiteMapInput = {
  circleCode: 'MNBL',
  circleName: 'Bloomington',
  circle: { lat: 44.85, lng: -93.25, radiusMiles: 7.5 },
  areas: [
    { code: '1', label: 'Richfield', boundary_geojson: SQUARE },
    { code: '2', label: null, boundary_geojson: SQUARE },
    { code: 'Outer Circle', label: 'Count circle', boundary_geojson: SQUARE },
  ],
  notCountedAreaCodes: ['2'],
  ebird: null,
  inat: null,
};

const SIGHTING = {
  speciesCode: 'snoowl1',
  comName: 'Snowy <b>Owl</b>',
  sciName: 'Bubo scandiacus',
  locId: 'L9',
  locName: 'Airport fields',
  obsDt: '2026-11-22 15:00',
  howMany: 2,
  lat: 44.86,
  lng: -93.24,
  subId: 'S100',
};

const EBIRD: WebsiteMapEbird = {
  hotspots: [{ locId: 'L1', locName: 'Lake Marsh', lat: 44.85, lng: -93.25, numSpeciesAllTime: 212 }],
  sightings: [
    { ...SIGHTING, speciesCode: 'bkcchi', comName: 'Black-capped Chickadee', howMany: undefined },
    { ...SIGHTING, speciesCode: 'amcro', comName: 'American Crow', locId: 'L1', locName: 'Lake Marsh', subId: 'S200' },
  ],
  notableSightings: [SIGHTING],
  fetchedAt: new Date(2026, 11, 16, 9, 5).getTime(),
};

const NO_EBIRD_POINTS: WebsiteMapEbird = { ...EBIRD, hotspots: [], sightings: [], notableSightings: [] };

const INAT_SIGHTING = {
  id: 501,
  sciName: 'Haliaeetus leucocephalus',
  comName: 'Bald <i>Eagle</i>',
  locName: 'River bottoms',
  obsDt: '2026-12-14 10:30',
  observer: 'river_watcher',
  licenseCode: 'cc-by-nc',
  lat: 44.81,
  lng: -93.21,
};

const INAT: WebsiteMapInat = {
  sightings: [
    INAT_SIGHTING,
    { ...INAT_SIGHTING, id: 502, comName: 'Common Raven', observer: 'private_owl', licenseCode: null },
    { ...INAT_SIGHTING, id: 503, comName: 'Barred Owl', observer: 'open_owl', licenseCode: 'cc0', obsDt: '2026-12-13' },
  ],
  fetchedAt: new Date(2026, 11, 16, 8, 40).getTime(),
};

const ALL_RIGHTS_RESERVED: WebsiteMapInat = { ...INAT, sightings: [INAT.sightings[1]] };

const INAT_CREDIT_HTML =
  'Observations from <a href="https://www.inaturalist.org" target="_blank" rel="noopener">iNaturalist</a>, ' +
  'shared by their observers under the license each one shows.';

describe('buildWebsiteMapHtml', () => {
  test('loads the MapLibre version the manager pins', () => {
    const manifest = JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')) as {
      dependencies: Record<string, string>;
    };
    const pin = manifest.dependencies['maplibre-gl'];
    assert.match(pin, /^\d+\.\d+\.\d+$/, 'jsDelivr needs an exact version, not a range');
    const html = buildWebsiteMapHtml(INPUT);
    assert.ok(html.includes(`maplibre-gl@${pin}/dist/maplibre-gl.mjs'`));
    assert.ok(html.includes(`maplibre-gl@${pin}/dist/maplibre-gl.css"`));
  });

  test('keeps a name that closes a script tag inside the script', () => {
    const html = buildWebsiteMapHtml({
      ...INPUT,
      circleName: 'Bloom</title><b>',
      areas: [{ code: '</script><script>alert(1)</script>', boundary_geojson: SQUARE }],
    });
    assert.equal(html.match(/<\/script>/g)?.length, 1);
    assert.ok(html.includes('\\u003c/script>\\u003cscript>alert(1)'));
    assert.ok(html.includes('<title>MNBL Bloom&lt;/title&gt;&lt;b&gt; count circle</title>'));
  });

  test('runs the page script with the map element and the config', () => {
    const html = buildWebsiteMapHtml({ ...INPUT, ebird: EBIRD });
    assert.match(html, /<div id="cbc-map-mnbl" /);
    const call = /\)\(maplibregl, document\.getElementById\('cbc-map-mnbl'\), (.*)\);\n<\/script>/.exec(html);
    assert.ok(call, 'the script calls the page script');
    assert.deepEqual(JSON.parse(call[1]), JSON.parse(JSON.stringify(buildWebsiteMapConfig({ ...INPUT, ebird: EBIRD }))));
  });

  test('credits eBird.org under the map with the time the eBird data was loaded', () => {
    const html = buildWebsiteMapHtml({ ...INPUT, ebird: EBIRD });
    const credit = /<p id="cbc-map-mnbl-credit">(.*)<\/p>/.exec(html);
    assert.ok(credit, 'the page has the eBird credit');
    assert.equal(
      credit[1],
      `${APP_CREDIT_HTML} ${ebirdAsOfText(EBIRD.fetchedAt)}. Data from <a href="https://ebird.org" target="_blank" rel="noopener">eBird.org</a>.`
    );
  });

  test('credits iNaturalist under the map with the time its sightings were loaded', () => {
    const html = buildWebsiteMapHtml({ ...INPUT, inat: INAT });
    const credit = /<p id="cbc-map-mnbl-credit">(.*)<\/p>/.exec(html);
    assert.ok(credit, 'the page has the iNaturalist credit');
    assert.equal(credit[1], `${APP_CREDIT_HTML} ${inatAsOfText(INAT.fetchedAt)}. ${INAT_CREDIT_HTML}`);
  });

  test('credits eBird and iNaturalist in one line when both are on the map', () => {
    const html = buildWebsiteMapHtml({ ...INPUT, ebird: EBIRD, inat: INAT });
    const credit = /<p id="cbc-map-mnbl-credit">(.*)<\/p>/.exec(html);
    assert.ok(credit, 'the page has the credit');
    assert.ok(credit[1].startsWith(`${APP_CREDIT_HTML} ${ebirdAsOfText(EBIRD.fetchedAt)}. Data from `));
    assert.ok(credit[1].endsWith(`. ${inatAsOfText(INAT.fetchedAt)}. ${INAT_CREDIT_HTML}`));
  });

  test('leaves the iNaturalist credit out with no sighting it may show', () => {
    for (const inat of [null, ALL_RIGHTS_RESERVED]) {
      const html = buildWebsiteMapHtml({ ...INPUT, inat });
      assert.doesNotMatch(html, /iNaturalist data as of/);
    }
  });

  test('leaves the eBird credit out with no eBird points', () => {
    for (const ebird of [null, NO_EBIRD_POINTS]) {
      const html = buildWebsiteMapHtml({ ...INPUT, ebird });
      assert.doesNotMatch(html, /eBird data as of/);
    }
  });

  test('credits CBC Circle Manager with a link to the app when no data is on the map', () => {
    const html = buildWebsiteMapHtml({ ...INPUT, ebird: null, inat: null });
    const credit = /<p id="cbc-map-mnbl-credit">(.*)<\/p>/.exec(html);
    assert.ok(credit, 'the page has the app credit');
    assert.equal(credit[1], APP_CREDIT_HTML);
  });
});

describe('buildWebsiteMapConfig', () => {
  test('labels each area but the outer circle, and grays a Not Counted area', () => {
    const config = buildWebsiteMapConfig(INPUT);
    assert.deepEqual(
      config.labels.features.map((f) => f.properties.text),
      ['Area 1', 'Area 2']
    );
    const [lng, lat] = config.labels.features[0].geometry.coordinates as number[];
    assert.deepEqual([lng.toFixed(6), lat.toFixed(6)], ['-93.250000', '44.850000']);
    assert.equal(config.areas.features.length, 3);
    assert.equal(config.areas.features[1].properties.fillColor, '#64748b');
    assert.equal(config.areas.features[2].properties.fillOpacity, 0);
  });

  test('fits the map to the 15-mile circle around the center', () => {
    const [west, south, east, north] = buildWebsiteMapConfig(INPUT).bounds;
    assert.ok(Math.abs((south + north) / 2 - 44.85) < 0.001);
    assert.ok(Math.abs((west + east) / 2 + 93.25) < 0.001);
    assert.ok(Math.abs(north - south - 15 / 69.05) < 0.01, `${north - south} degrees of latitude`);
  });

  test('writes each hotspot with only the fields its popup shows', () => {
    const ebird = buildWebsiteMapConfig({ ...INPUT, ebird: EBIRD }).ebird;
    assert.deepEqual(ebird?.hotspots.features, [
      {
        type: 'Feature',
        properties: { locId: 'L1', locName: 'Lake Marsh', numSpeciesAllTime: 212 },
        geometry: { type: 'Point', coordinates: [-93.25, 44.85] },
      },
    ]);
  });

  test('groups sightings by location, notable first, with only the fields the popup shows', () => {
    const ebird = buildWebsiteMapConfig({ ...INPUT, ebird: EBIRD }).ebird;
    assert.deepEqual(
      ebird?.locations.features.map((f) => [f.geometry.coordinates, f.properties]),
      [
        [
          [-93.24, 44.86],
          {
            locId: 'L9',
            locName: 'Airport fields',
            isNotable: true,
            sightings: [
              { comName: 'Snowy <b>Owl</b>', howMany: 2, date: '2026-11-22', subId: 'S100', isNotable: true },
              { comName: 'Black-capped Chickadee', howMany: null, date: '2026-11-22', subId: 'S100', isNotable: false },
            ],
          },
        ],
        [
          [-93.24, 44.86],
          {
            locId: 'L1',
            locName: 'Lake Marsh',
            isNotable: false,
            sightings: [{ comName: 'American Crow', howMany: 2, date: '2026-11-22', subId: 'S200', isNotable: false }],
          },
        ],
      ]
    );
  });

  test('has no eBird layers with no eBird data or none loaded', () => {
    assert.equal(buildWebsiteMapConfig(INPUT).ebird, null);
    assert.equal(buildWebsiteMapConfig({ ...INPUT, ebird: NO_EBIRD_POINTS }).ebird, null);
  });

  test('writes each licensed iNaturalist sighting with its credit, leaving out all rights reserved', () => {
    const inat = buildWebsiteMapConfig({ ...INPUT, inat: INAT }).inat;
    assert.deepEqual(
      inat?.features.map((f) => [f.geometry.coordinates, f.properties]),
      [
        [
          [-93.21, 44.81],
          {
            id: 501,
            comName: 'Bald <i>Eagle</i>',
            date: '2026-12-14',
            credit: 'by river_watcher, CC BY-NC',
            url: 'https://www.inaturalist.org/observations/501',
          },
        ],
        [
          [-93.21, 44.81],
          {
            id: 503,
            comName: 'Barred Owl',
            date: '2026-12-13',
            credit: 'by open_owl, CC0',
            url: 'https://www.inaturalist.org/observations/503',
          },
        ],
      ]
    );
    assert.doesNotMatch(buildWebsiteMapHtml({ ...INPUT, inat: INAT }), /private_owl|Common Raven/);
  });

  test('has no iNaturalist layer with none loaded or only all-rights-reserved ones', () => {
    assert.equal(buildWebsiteMapConfig(INPUT).inat, null);
    assert.equal(buildWebsiteMapConfig({ ...INPUT, inat: ALL_RIGHTS_RESERVED }).inat, null);
    assert.equal(buildWebsiteMapConfig({ ...INPUT, inat: { ...INAT, sightings: [] } }).inat, null);
  });

  test('keeps hotspots alone when no sighting was loaded', () => {
    const ebird = buildWebsiteMapConfig({ ...INPUT, ebird: { ...NO_EBIRD_POINTS, hotspots: EBIRD.hotspots } }).ebird;
    assert.equal(ebird?.hotspots.features.length, 1);
    assert.deepEqual(ebird?.locations.features, []);
  });
});

test('ebirdAsOfText gives the date and time in this computer\'s time zone', () => {
  assert.match(ebirdAsOfText(EBIRD.fetchedAt), /^eBird data as of Dec 16, 2026, 9:05\sAM \S+$/);
});

test('websiteMapFileName keeps one name per circle', () => {
  assert.equal(websiteMapFileName('MNBL'), 'mnbl-website-map.html');
  assert.equal(websiteMapFileName('MN B/L'), 'mn-b-l-website-map.html');
});

class FakeElement {
  readonly children: FakeElement[] = [];
  readonly attributes = new Map<string, string>();
  textContent = '';
  className = '';
  readonly tag: string;
  constructor(tag: string) {
    this.tag = tag;
  }
  append(...nodes: FakeElement[]) {
    this.children.push(...nodes);
  }
  setAttribute(name: string, value: string) {
    this.attributes.set(name, value);
  }
  get allText(): string {
    return this.textContent + this.children.map((c) => c.allText).join('');
  }
  find(tag: string): FakeElement[] {
    return [...(this.tag === tag ? [this] : []), ...this.children.flatMap((c) => c.find(tag))];
  }
}

type Handler = (event?: unknown) => void;

class FakeMap {
  static last: FakeMap;
  readonly sources = new Map<string, { attribution?: string; data: { features: { properties: Record<string, unknown> }[] } }>();
  readonly layers: string[] = [];
  readonly handlers: { type: string; fn: Handler }[] = [];
  style: unknown;
  rendered: unknown[] = [];
  constructor(options: { style: unknown }) {
    FakeMap.last = this;
    this.style = options.style;
  }
  addControl() {}
  on(type: string, layerOrFn: string | Handler, fn?: Handler) {
    this.handlers.push({ type, fn: typeof layerOrFn === 'function' ? layerOrFn : (fn as Handler) });
  }
  once(type: string, fn: Handler) {
    this.on(type, fn);
  }
  emit(type: string, event?: unknown) {
    this.handlers.filter((h) => h.type === type).forEach((h) => h.fn(event));
  }
  addSource(id: string, spec: never) {
    this.sources.set(id, spec);
  }
  addLayer(spec: { id: string }) {
    this.layers.push(spec.id);
  }
  setStyle(style: unknown) {
    this.style = style;
  }
  queryRenderedFeatures() {
    return this.rendered;
  }
  getCanvas() {
    return { style: {} };
  }
}

class FakePopup {
  static opened: FakeElement[] = [];
  content: FakeElement | undefined;
  setLngLat() {
    return this;
  }
  setDOMContent(content: FakeElement) {
    this.content = content;
    return this;
  }
  addTo() {
    FakePopup.opened.push(this.content as FakeElement);
    return this;
  }
}

const FAKE_MAPLIBRE = { Map: FakeMap, Popup: FakePopup, NavigationControl: class {} } as unknown as typeof MapLibre;
const CONTAINER = { ownerDocument: { createElement: (tag: string) => new FakeElement(tag) } } as unknown as HTMLElement;

// The page carries the function's source text, so the tests run that text, not the module's binding.
const runFromSource = new Function(`return (${runWebsiteMap.toString()});`)() as typeof runWebsiteMap;

afterEach(() => {
  FakePopup.opened = [];
});

function loadMap(ebird: WebsiteMapEbird | null, inat: WebsiteMapInat | null = null): FakeMap {
  runFromSource(FAKE_MAPLIBRE, CONTAINER, buildWebsiteMapConfig({ ...INPUT, ebird, inat }));
  const map = FakeMap.last;
  map.emit('style.load');
  map.emit('load');
  return map;
}

function clickOn(map: FakeMap, layer: string, properties: Record<string, unknown>): FakeElement {
  map.rendered = [{ properties, layer: { id: layer } }];
  map.emit('click', { point: [0, 0], lngLat: [0, 0] });
  const [popup] = FakePopup.opened;
  assert.ok(popup, 'a popup opens');
  return popup;
}

const AREA_LAYERS = ['cbc-areas-fill', 'cbc-areas-line', 'cbc-circle-line', 'cbc-area-labels'];

describe('runWebsiteMap', () => {
  test('draws only the circle and areas with no eBird data', () => {
    for (const ebird of [null, NO_EBIRD_POINTS]) {
      const map = loadMap(ebird);
      assert.deepEqual(map.layers, AREA_LAYERS);
      assert.equal(map.sources.has('cbc-ebird-hotspots'), false);
      assert.equal(map.handlers.some((h) => h.type === 'click'), false);
    }
  });

  test('adds the iNaturalist sightings from the page, credited to iNaturalist', (t) => {
    const fetch = t.mock.method(globalThis, 'fetch');
    const map = loadMap(EBIRD, INAT);
    assert.equal(fetch.mock.callCount(), 0);
    assert.deepEqual(map.layers, [...AREA_LAYERS, 'cbc-ebird-hotspots', 'cbc-ebird-sightings', 'cbc-inat-sightings']);
    const inat = map.sources.get('cbc-inat-sightings');
    assert.deepEqual(inat?.data.features.map((f) => f.properties.id), [501, 503]);
    assert.match(inat?.attribution ?? '', /href="https:\/\/www\.inaturalist\.org"/);
    assert.equal(map.handlers.filter((h) => h.type === 'click').length, 1);
  });

  test('opens an iNaturalist popup with the observer, license, observation link, and credit', () => {
    // MapLibre hands back a rendered feature's properties flat, and the ID may come back as a string.
    const popup = clickOn(loadMap(null, INAT), 'cbc-inat-sightings', { id: '501' });
    const [observation, credit] = popup.find('a');
    assert.equal(observation.attributes.get('href'), 'https://www.inaturalist.org/observations/501');
    assert.equal(observation.textContent, 'Bald <i>Eagle</i>');
    assert.deepEqual(popup.find('li').map((li) => li.allText), ['Bald <i>Eagle</i>: 2026-12-14, by river_watcher, CC BY-NC']);
    assert.match(popup.allText, /Observations from iNaturalist$/);
    assert.equal(credit.attributes.get('href'), 'https://www.inaturalist.org');
    assert.doesNotMatch(popup.allText, /eBird/);
  });

  test('lists every iNaturalist sighting under the click in one popup', () => {
    const map = loadMap(EBIRD, INAT);
    map.rendered = [
      { properties: { id: 501 }, layer: { id: 'cbc-inat-sightings' } },
      { properties: { id: 503 }, layer: { id: 'cbc-inat-sightings' } },
      { properties: { locId: 'L9' }, layer: { id: 'cbc-ebird-sightings' } },
    ];
    map.emit('click', { point: [0, 0], lngLat: [0, 0] });
    assert.equal(FakePopup.opened.length, 1);
    const links = FakePopup.opened[0].find('a').map((a) => a.attributes.get('href'));
    assert.deepEqual(links, [
      'https://www.inaturalist.org/observations/501',
      'https://www.inaturalist.org/observations/503',
      'https://www.inaturalist.org',
    ]);
  });

  test('adds hotspots and sightings per location from the page, credited to eBird', (t) => {
    const fetch = t.mock.method(globalThis, 'fetch');
    const map = loadMap(EBIRD);
    assert.equal(fetch.mock.callCount(), 0);
    assert.deepEqual(map.layers, [...AREA_LAYERS, 'cbc-ebird-hotspots', 'cbc-ebird-sightings']);
    const sightings = map.sources.get('cbc-ebird-sightings');
    assert.deepEqual(
      sightings?.data.features.map((f) => [f.properties.locId, f.properties.isNotable]),
      [
        ['L9', true],
        ['L1', false],
      ]
    );
    assert.match(sightings?.attribution ?? '', /href="https:\/\/ebird\.org"/);
    assert.match(map.sources.get('cbc-ebird-hotspots')?.attribution ?? '', /href="https:\/\/ebird\.org"/);
  });

  test('opens a sightings popup with the names as text and an eBird credit', () => {
    const popup = clickOn(loadMap(EBIRD), 'cbc-ebird-sightings', { locId: 'L9' });
    const items = popup.find('li');
    assert.deepEqual(items.map((li) => li.textContent), [
      'Notable: Snowy <b>Owl</b>: 2, 2026-11-22 ',
      'Black-capped Chickadee: present, 2026-11-22 ',
    ]);
    assert.equal(items[0].className, 'is-notable');
    assert.equal(items[0].find('a')[0].attributes.get('href'), 'https://ebird.org/checklist/S100');
    assert.match(popup.allText, /Data from eBird\.org$/);
    assert.equal(popup.find('a').at(-1)?.attributes.get('href'), 'https://ebird.org');
  });

  test('links the hotspot in the popup of sightings made there', () => {
    const popup = clickOn(loadMap(EBIRD), 'cbc-ebird-sightings', { locId: 'L1' });
    assert.equal(popup.find('a')[0].attributes.get('href'), 'https://ebird.org/hotspot/L1');
    assert.match(popup.allText, /All-time species: 212/);
    assert.deepEqual(popup.find('li').map((li) => li.textContent), ['American Crow: 2, 2026-11-22 ']);
  });

  test('opens a hotspot popup linking the hotspot', () => {
    const popup = clickOn(loadMap(EBIRD), 'cbc-ebird-hotspots', { locId: 'L1' });
    assert.equal(popup.find('a')[0].attributes.get('href'), 'https://ebird.org/hotspot/L1');
    assert.match(popup.allText, /All-time species: 212/);
    assert.equal(popup.find('li').length, 0);
  });

  test('swaps in an empty style when the basemap fails to load', () => {
    runFromSource(FAKE_MAPLIBRE, CONTAINER, buildWebsiteMapConfig(INPUT));
    const map = FakeMap.last;
    map.emit('error');
    assert.deepEqual(map.style, { version: 8, sources: {}, layers: [] });
  });

  test('keeps the basemap on an error after it loads', () => {
    runFromSource(FAKE_MAPLIBRE, CONTAINER, buildWebsiteMapConfig(INPUT));
    const map = FakeMap.last;
    map.emit('style.load');
    map.emit('error');
    assert.equal(map.style, 'https://tiles.openfreemap.org/styles/liberty');
  });
});

import { afterEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type * as MapLibre from 'maplibre-gl';
import {
  WEBSITE_MAP_MAPLIBRE_VERSION,
  buildWebsiteMapConfig,
  buildWebsiteMapHtml,
  ebirdAsOfText,
  runWebsiteMap,
  websiteMapFileName,
  type WebsiteMapEbird,
  type WebsiteMapInput,
} from './websiteMap.ts';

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

describe('buildWebsiteMapHtml', () => {
  test('loads the MapLibre version the manager pins', () => {
    const manifest = JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')) as {
      dependencies: Record<string, string>;
    };
    assert.equal(WEBSITE_MAP_MAPLIBRE_VERSION, manifest.dependencies['maplibre-gl']);
    const html = buildWebsiteMapHtml(INPUT);
    assert.match(html, /maplibre-gl@6\.20\.0\/dist\/maplibre-gl\.mjs'/);
    assert.match(html, /maplibre-gl@6\.20\.0\/dist\/maplibre-gl\.css"/);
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
      `${ebirdAsOfText(EBIRD.fetchedAt)}. Data from <a href="https://ebird.org" target="_blank" rel="noopener">eBird.org</a>.`
    );
  });

  test('leaves the eBird credit out with no eBird points', () => {
    for (const ebird of [null, NO_EBIRD_POINTS]) {
      const html = buildWebsiteMapHtml({ ...INPUT, ebird });
      assert.doesNotMatch(html, /<p id="cbc-map-mnbl-credit">/);
      assert.doesNotMatch(html, /eBird data as of/);
    }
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

function loadMap(ebird: WebsiteMapEbird | null): FakeMap {
  runFromSource(FAKE_MAPLIBRE, CONTAINER, buildWebsiteMapConfig({ ...INPUT, ebird }));
  const map = FakeMap.last;
  map.emit('style.load');
  map.emit('load');
  return map;
}

function clickOn(map: FakeMap, layer: string, locId: string): FakeElement {
  map.rendered = [{ properties: { locId }, layer: { id: layer } }];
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
    }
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
    const popup = clickOn(loadMap(EBIRD), 'cbc-ebird-sightings', 'L9');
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
    const popup = clickOn(loadMap(EBIRD), 'cbc-ebird-sightings', 'L1');
    assert.equal(popup.find('a')[0].attributes.get('href'), 'https://ebird.org/hotspot/L1');
    assert.match(popup.allText, /All-time species: 212/);
    assert.deepEqual(popup.find('li').map((li) => li.textContent), ['American Crow: 2, 2026-11-22 ']);
  });

  test('opens a hotspot popup linking the hotspot', () => {
    const popup = clickOn(loadMap(EBIRD), 'cbc-ebird-hotspots', 'L1');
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

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hotspotClickHtml, hotspotHoverHtml, inatSightingHtml, notableSightingHtml, sightingHtml } from './popupHtml.ts';
import type { EbirdHotspot, EbirdObservation } from '@birdspotter/birding-core/ebird.ts';
import type { InatSighting } from '@birdspotter/birding-core/inaturalist.ts';

const hotspot = {
  locId: 'L123',
  locName: 'Lake <Park>',
  lat: 1,
  lng: 2,
  numSpeciesAllTime: 210,
  latestObsDt: '2026-11-20 08:00',
} as EbirdHotspot;

const sighting = {
  comName: 'Snowy Owl',
  sciName: 'Bubo scandiacus',
  subId: 'S 9',
  locName: 'Pier & Dock',
  obsDt: '2026-11-21 07:30',
} as EbirdObservation;

test('hotspot names are escaped in both popups', () => {
  assert.match(hotspotHoverHtml(hotspot), /Lake &lt;Park&gt;/);
  assert.match(hotspotClickHtml(hotspot), /Lake &lt;Park&gt;/);
});

test('only the click popup links to eBird', () => {
  assert.doesNotMatch(hotspotHoverHtml(hotspot), /href=/);
  assert.match(hotspotClickHtml(hotspot), /ebird\.org\/hotspot\/L123/);
});

test('every popup credits eBird.org and the clickable ones link to it', () => {
  assert.match(hotspotHoverHtml(hotspot), /Data from eBird\.org/);
  assert.match(hotspotClickHtml(hotspot), /href="https:\/\/ebird\.org"[^>]*>eBird\.org</);
  assert.match(sightingHtml(sighting), /href="https:\/\/ebird\.org"[^>]*>eBird\.org</);
});

test('a hotspot without a latest observation omits that line', () => {
  const html = hotspotHoverHtml({ ...hotspot, latestObsDt: undefined });
  assert.doesNotMatch(html, /Latest obs/);
});

test('a sighting with no count reads as present and the checklist id is URL-encoded', () => {
  const html = sightingHtml(sighting);
  assert.match(html, /X \(present\)/);
  assert.match(html, /checklist\/S%209/);
  assert.match(html, /Pier &amp; Dock/);
});

test('a sighting with a count shows the number', () => {
  assert.match(sightingHtml({ ...sighting, howMany: 2 }), /Count: <strong>2<\/strong>/);
});

test('a notable sighting popup carries its review mark instead of Recent Sighting', () => {
  const confirmed = notableSightingHtml({ ...sighting, obsValid: true });
  assert.match(confirmed, /class="tooltip-tag tag-notable">Notable, confirmed</);
  assert.doesNotMatch(confirmed, /Recent Sighting/);
  assert.match(notableSightingHtml(sighting), /class="tooltip-tag tag-notable">Notable</);
  assert.match(sightingHtml(sighting), /class="tooltip-tag tag-sighting">Recent Sighting</);
});

const inatSighting: InatSighting = {
  id: 77,
  sciName: 'Strix varia',
  comName: 'Barred <Owl>',
  locName: 'Creek & Woods',
  obsDt: '2026-12-14 06:10',
  observer: 'owl<fan>',
  licenseCode: 'cc-by-nc',
  lat: 1,
  lng: 2,
};

test('an iNaturalist popup escapes its text and carries the observer, license, observation link, and credit', () => {
  const html = inatSightingHtml(inatSighting);
  assert.match(html, /Barred &lt;Owl&gt;/);
  assert.match(html, /Location: Creek &amp; Woods/);
  assert.match(html, /by owl&lt;fan&gt;, CC BY-NC/);
  assert.match(html, /href="https:\/\/www\.inaturalist\.org\/observations\/77"/);
  assert.match(html, /Observation from <a href="https:\/\/www\.inaturalist\.org"/);
});

test('an iNaturalist popup with no place named leaves out the location line', () => {
  assert.doesNotMatch(inatSightingHtml({ ...inatSighting, locName: '' }), /Location:/);
});

import * as maplibregl from 'maplibre-gl';
import type { EbirdHotspot, EbirdObservation } from '@birdspotter/birding-core/ebird.ts';
import type { InatSighting } from '@birdspotter/birding-core/inaturalist.ts';
import { areaDisplayName } from './mapText.ts';
import { BINOCULARS_SVG, BIRD_SVG } from './mapIcons.ts';
import { nearbyCircleLabelText } from './nearbyAudubonCircles.ts';
import { hotspotClickHtml, hotspotHoverHtml, inatSightingHtml, notableSightingHtml, sightingHtml } from './popupHtml.ts';

const MARKER_LOOKS = {
  hotspot: { className: 'marker-hotspot', svg: BINOCULARS_SVG },
  sighting: { className: 'marker-sighting', svg: BIRD_SVG },
  notable: { className: 'marker-notable', svg: BIRD_SVG },
  inat: { className: 'marker-inat', svg: BIRD_SVG },
} as const;

function createIconMarkerElement(kind: keyof typeof MARKER_LOOKS, title: string): HTMLDivElement {
  const look = MARKER_LOOKS[kind];
  const el = document.createElement('div');
  el.className = `map-icon-marker ${look.className}`;
  el.innerHTML = look.svg;
  el.setAttribute('role', 'button');
  el.setAttribute('aria-label', title);
  return el;
}

function addIconMarker(
  map: maplibregl.Map,
  el: HTMLDivElement,
  position: { lng: number; lat: number },
  hoverHtml: string,
  clickHtml: string
): maplibregl.Marker {
  const hoverPopup = new maplibregl.Popup({
    offset: 16,
    closeButton: false,
    closeOnClick: false,
  }).setHTML(hoverHtml);
  const clickPopup = new maplibregl.Popup({ offset: 16 }).setHTML(clickHtml);

  el.addEventListener('mouseenter', () => {
    if (!clickPopup.isOpen()) hoverPopup.setLngLat([position.lng, position.lat]).addTo(map);
  });
  el.addEventListener('mouseleave', () => hoverPopup.remove());

  return new maplibregl.Marker({ element: el })
    .setLngLat([position.lng, position.lat])
    .setPopup(clickPopup)
    .addTo(map);
}

export function addHotspotMarker(map: maplibregl.Map, h: EbirdHotspot): maplibregl.Marker {
  const el = createIconMarkerElement('hotspot', `Hotspot: ${h.locName}`);
  return addIconMarker(map, el, h, hotspotHoverHtml(h), hotspotClickHtml(h));
}

export function addSightingMarker(map: maplibregl.Map, s: EbirdObservation): maplibregl.Marker {
  const el = createIconMarkerElement('sighting', `Sighting: ${s.comName}`);
  const html = sightingHtml(s);
  return addIconMarker(map, el, s, html, html);
}

export function addNotableSightingMarker(map: maplibregl.Map, s: EbirdObservation): maplibregl.Marker {
  const el = createIconMarkerElement('notable', `Notable sighting: ${s.comName}`);
  const html = notableSightingHtml(s);
  return addIconMarker(map, el, s, html, html);
}

export function addInatSightingMarker(map: maplibregl.Map, s: InatSighting): maplibregl.Marker {
  const el = createIconMarkerElement('inat', `iNaturalist sighting: ${s.comName}`);
  const html = inatSightingHtml(s);
  return addIconMarker(map, el, s, html, html);
}

/** @param position the place as `[lng, lat]`; the dot sits on it with the name below */
export function addPlaceMarker(map: maplibregl.Map, name: string, position: [number, number]): maplibregl.Marker {
  const el = document.createElement('div');
  el.className = 'map-place-marker';
  el.setAttribute('aria-label', name);
  const dot = document.createElement('span');
  dot.className = 'map-place-dot';
  const label = document.createElement('span');
  label.className = 'map-place-label';
  label.textContent = name;
  el.append(dot, label);
  return new maplibregl.Marker({ element: el, anchor: 'top', offset: [0, -8] }).setLngLat(position).addTo(map);
}

export function addAreaLabelMarker(
  map: maplibregl.Map,
  code: string,
  center: [number, number],
  onClick: () => void
): maplibregl.Marker {
  const el = document.createElement('div');
  el.className = 'area-label-pill';
  el.textContent = areaDisplayName(code);
  el.addEventListener('click', (ev) => {
    ev.stopPropagation();
    onClick();
  });
  return new maplibregl.Marker({ element: el }).setLngLat(center).addTo(map);
}

export interface NearbyCircleLabelHandle {
  update(isOverlapping: boolean): void;
  remove(): void;
}

export function addNearbyCircleLabelMarker(
  map: maplibregl.Map,
  circle: { readonly code: string; readonly name: string; readonly lat: number; readonly lng: number },
  isOverlapping: boolean
): NearbyCircleLabelHandle {
  const el = document.createElement('div');
  el.className = `nearby-circle-label${isOverlapping ? ' is-overlapping' : ''}`;
  el.textContent = nearbyCircleLabelText(circle);
  const marker = new maplibregl.Marker({ element: el }).setLngLat([circle.lng, circle.lat]).addTo(map);
  return {
    update(nextOverlapping) {
      el.classList.toggle('is-overlapping', nextOverlapping);
    },
    remove() {
      marker.remove();
    },
  };
}

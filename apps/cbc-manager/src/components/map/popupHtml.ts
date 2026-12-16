import {
  EBIRD_SITE_URL,
  ebirdChecklistUrl,
  notableReportLabel,
  type EbirdHotspot,
  type EbirdObservation,
} from '@birdspotter/birding-core/ebird.ts';
import {
  INATURALIST_SITE_URL,
  inatCreditText,
  inatObservationUrl,
  type InatSighting,
} from '@birdspotter/birding-core/inaturalist.ts';
import { escapeHtml } from './mapText.ts';

const EBIRD_SOURCE_TEXT_HTML = '<div class="tooltip-source">Data from eBird.org</div>';
const EBIRD_SOURCE_LINK_HTML = `<div class="tooltip-source">Data from <a href="${EBIRD_SITE_URL}" target="_blank" rel="noreferrer">eBird.org</a></div>`;

function hotspotSummaryHtml(h: EbirdHotspot): string {
  return `<div class="tooltip-tag tag-hotspot">Hotspot</div>
          <strong>${escapeHtml(h.locName)}</strong>
          <div>All-time species: <strong>${h.numSpeciesAllTime ?? '—'}</strong></div>
          ${h.latestObsDt ? `<div>Latest obs: ${escapeHtml(h.latestObsDt)}</div>` : ''}`;
}

export function hotspotHoverHtml(h: EbirdHotspot): string {
  return `<div class="map-tooltip">${hotspotSummaryHtml(h)}${EBIRD_SOURCE_TEXT_HTML}</div>`;
}

export function hotspotClickHtml(h: EbirdHotspot): string {
  return `<div class="map-tooltip">${hotspotSummaryHtml(h)}
          <div><a href="https://ebird.org/hotspot/${encodeURIComponent(h.locId)}" target="_blank" rel="noreferrer">Open in eBird &rarr;</a></div>
          ${EBIRD_SOURCE_LINK_HTML}
        </div>`;
}

function observationHtml(tagClass: string, tagText: string, s: EbirdObservation): string {
  const countText = s.howMany !== undefined ? String(s.howMany) : 'X (present)';
  return `<div class="map-tooltip">
        <div class="tooltip-tag ${tagClass}">${escapeHtml(tagText)}</div>
        <strong>${escapeHtml(s.comName)}</strong> <em>(${escapeHtml(s.sciName)})</em>
        <div>Count: <strong>${escapeHtml(countText)}</strong></div>
        <div>Location: ${escapeHtml(s.locName)}</div>
        <div>Date: ${escapeHtml(s.obsDt)}</div>
        <div><a href="${ebirdChecklistUrl(s.subId)}" target="_blank" rel="noreferrer">View Checklist &rarr;</a></div>
        ${EBIRD_SOURCE_LINK_HTML}
      </div>`;
}

export function sightingHtml(s: EbirdObservation): string {
  return observationHtml('tag-sighting', 'Recent Sighting', s);
}

export function notableSightingHtml(s: EbirdObservation): string {
  return observationHtml('tag-notable', notableReportLabel(s), s);
}

export function inatSightingHtml(s: InatSighting): string {
  const location = s.locName === '' ? '' : `<div>Location: ${escapeHtml(s.locName)}</div>`;
  return `<div class="map-tooltip">
        <div class="tooltip-tag tag-inat">iNaturalist</div>
        <strong>${escapeHtml(s.comName)}</strong> <em>(${escapeHtml(s.sciName)})</em>
        ${location}
        <div>Date: ${escapeHtml(s.obsDt)}</div>
        <div>${escapeHtml(inatCreditText(s))}</div>
        <div><a href="${inatObservationUrl(s.id)}" target="_blank" rel="noreferrer">View Observation &rarr;</a></div>
        <div class="tooltip-source">Observation from <a href="${INATURALIST_SITE_URL}" target="_blank" rel="noreferrer">iNaturalist</a></div>
      </div>`;
}

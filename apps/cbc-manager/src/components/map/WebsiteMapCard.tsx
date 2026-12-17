import { useState } from 'react';
import { isOuterCircleBoundary } from './mapText';
import type { AreaBoundaryItem } from './types';
import {
  buildWebsiteMapHtml,
  ebirdAsOfText,
  inatAsOfText,
  isLicensedForWebsite,
  websiteMapFileName,
  type WebsiteMapInput,
} from './websiteMap';

interface Props {
  circleCode: string;
  circleName: string;
  circle: WebsiteMapInput['circle'];
  /** Area outlines only */
  areas: readonly AreaBoundaryItem[];
  notCountedAreaCodes: readonly string[];
  /** The eBird data loaded on the map, or null with none loaded */
  ebird: WebsiteMapInput['ebird'];
  /** The iNaturalist sightings loaded on the map, or null with none loaded */
  inat: WebsiteMapInput['inat'];
  /** Whether an eBird key is saved, so loading the map can add eBird data */
  hasKey: boolean;
}

function downloadHtml(fileName: string, html: string) {
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

function ebirdNote(ebird: WebsiteMapInput['ebird'], hasKey: boolean): string {
  if (!hasKey) {
    return 'To include eBird hotspots and sightings, add your free eBird key on the Help & API Keys tab, then click Load Hotspots & Sightings on the map above again.';
  }
  const hasPoints = ebird !== null && ebird.hotspots.length + ebird.sightings.length + ebird.notableSightings.length > 0;
  if (!hasPoints) return 'To include eBird hotspots and sightings, load eBird data on the map above first.';
  const { hotspots, sightings, notableSightings, fetchedAt } = ebird;
  return (
    `It includes the eBird data loaded on the map above: ${hotspots.length} hotspots, ${notableSightings.length} ` +
    `notable species, and ${sightings.length} other recent species (${ebirdAsOfText(fetchedAt)}). The eBird points ` +
    'are a snapshot, so for newer sightings, load eBird data again and make the map again.'
  );
}

function inatNote(inat: WebsiteMapInput['inat']): string | null {
  if (inat === null || inat.sightings.length === 0) return null;
  const shown = inat.sightings.filter(isLicensedForWebsite).length;
  const reserved = inat.sightings.length - shown;
  if (shown === 0) {
    return (
      'It leaves out the iNaturalist sightings loaded on the map: each is marked all rights reserved, since its ' +
      'observer has not licensed it for another site.'
    );
  }
  const leftOut =
    reserved === 0
      ? ''
      : ` It leaves out ${reserved === 1 ? '1 sighting' : `${reserved} sightings`} marked all rights reserved, ` +
        'since those observers have not licensed them for another site.';
  return (
    `It includes ${shown === 1 ? '1 iNaturalist sighting' : `${shown} iNaturalist sightings`} loaded on the map ` +
    `(${inatAsOfText(inat.fetchedAt)}), each with its observer and license.${leftOut}`
  );
}

export function WebsiteMapCard({ circleCode, circleName, circle, areas, notCountedAreaCodes, ebird, inat, hasKey }: Props) {
  const inatText = inatNote(inat);
  const [status, setStatus] = useState<string | null>(null);
  const areaCount = areas.filter((a) => !isOuterCircleBoundary(a.code, a.label)).length;

  function buildHtml(): string {
    return buildWebsiteMapHtml({
      circleCode,
      circleName,
      circle,
      areas,
      notCountedAreaCodes,
      ebird,
      inat,
    });
  }

  function copyHtml() {
    navigator.clipboard.writeText(buildHtml()).then(
      () => setStatus('Copied. Paste it into an HTML or embed block on your site.'),
      () => setStatus('Could not copy to the clipboard. Use Download HTML instead.')
    );
  }

  function saveHtml() {
    const fileName = websiteMapFileName(circleCode);
    downloadHtml(fileName, buildHtml());
    setStatus(`Saved ${fileName}.`);
  }

  return (
    <div className="card">
      <h2>Map for Your Website</h2>
      <p className="muted">
        Your circle and {areaCount === 1 ? 'its 1 area' : `its ${areaCount} areas`} as a live map for your
        count&apos;s website, on the same street map, with no key or account. Copy the HTML into an HTML or embed block
        in your site builder, or download the file, upload it to your site, and show it in an iframe. The areas are
        written into the map, so after you change them, make it again.
      </p>
      <p className="muted">{ebirdNote(ebird, hasKey)}</p>
      {inatText && <p className="muted">{inatText}</p>}
      <div className="row-actions">
        <button
          type="button"
          className="btn-primary"
          title="Copy a live map of your circle and its areas as HTML, to paste into an HTML or embed block on your site"
          onClick={copyHtml}
        >
          Copy HTML
        </button>
        <button
          type="button"
          title="Save the live map as an HTML file, to upload to your site and show in an iframe"
          onClick={saveHtml}
        >
          Download HTML
        </button>
      </div>
      {status && (
        <p className="muted" role="status">
          {status}
        </p>
      )}
    </div>
  );
}

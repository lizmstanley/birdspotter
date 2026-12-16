import { useState } from 'react';
import { isOuterCircleBoundary } from './mapText';
import type { AreaBoundaryItem } from './types';
import { buildWebsiteMapHtml, isEbirdDataUrl, websiteMapFileName, type WebsiteMapInput } from './websiteMap';

interface Props {
  circleCode: string;
  circleName: string;
  circle: WebsiteMapInput['circle'];
  /** Area outlines only */
  areas: readonly AreaBoundaryItem[];
  notCountedAreaCodes: readonly string[];
}

function downloadHtml(fileName: string, html: string) {
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

export function WebsiteMapCard({ circleCode, circleName, circle, areas, notCountedAreaCodes }: Props) {
  const [ebirdDataUrl, setEbirdDataUrl] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const address = ebirdDataUrl.trim();
  const isAddressValid = address === '' || isEbirdDataUrl(address);
  const areaCount = areas.filter((a) => !isOuterCircleBoundary(a.code, a.label)).length;

  function buildHtml(): string {
    return buildWebsiteMapHtml({
      circleCode,
      circleName,
      circle,
      areas,
      notCountedAreaCodes,
      ebirdDataUrl: address === '' ? null : address,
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
      <label className="website-map-field">
        <span>Your eBird data address (optional)</span>
        <input
          type="url"
          inputMode="url"
          spellCheck={false}
          placeholder="https://"
          value={ebirdDataUrl}
          aria-invalid={!isAddressValid}
          onChange={(e) => {
            setEbirdDataUrl(e.target.value);
            setStatus(null);
          }}
        />
      </label>
      <p className="muted">
        An address you run that answers your circle&apos;s eBird hotspots, recent sightings, and notable sightings as
        JSON (<code>fetchedAt</code>, <code>hotspots</code>, <code>sightings</code>, <code>notableSightings</code>, in
        eBird API 2.0 form). The map reads it each time the page opens and shows the points, credited to eBird. It must
        allow requests from your site (CORS). If it can&apos;t be read, the map shows without them.
      </p>
      {!isAddressValid && (
        <p className="website-map-warning" role="alert">
          Enter one address that starts with https://, or leave it empty.
        </p>
      )}
      <div className="row-actions">
        <button type="button" className="btn-primary" disabled={!isAddressValid} onClick={copyHtml}>
          Copy HTML
        </button>
        <button type="button" disabled={!isAddressValid} onClick={saveHtml}>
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

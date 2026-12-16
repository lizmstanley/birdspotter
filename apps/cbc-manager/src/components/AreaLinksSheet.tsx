import { useMemo } from 'react';
import { fullLengthNote, type AreaLinkEntry } from '../services/areaLinks';
import { qrCodeDataUrl } from '../services/qrCode';
import { SkippedAreaList } from './SkippedAreaList';

interface Props {
  circleCode: string;
  circleName: string;
  /** Null while the links are being made. */
  entries: readonly AreaLinkEntry[] | null;
  backLabel: string;
  onBack: () => void;
}

export function FullLengthNote({ entries }: { entries: readonly AreaLinkEntry[] }) {
  const note = fullLengthNote(entries);
  return note && <p className="muted">{note}</p>;
}

export function AreaLinksSheet({ circleCode, circleName, entries, backLabel, onBack }: Props) {
  const printable = useMemo(
    () =>
      (entries ?? []).flatMap(({ areaCode, areaName, result }) =>
        result.status === 'ok'
          ? [{ areaCode, areaName, url: result.link.url, qrImageUrl: qrCodeDataUrl(result.link.url) }]
          : []
      ),
    [entries]
  );

  return (
    <div className="card area-links-sheet">
      <div className="card-header area-links-no-print">
        <p className="muted">Print to paper, or choose Save as PDF in the print window.</p>
        <div className="row-actions">
          <button type="button" className="btn-primary" disabled={printable.length === 0} onClick={() => window.print()}>
            Print
          </button>
          <button type="button" onClick={onBack}>
            {backLabel}
          </button>
        </div>
      </div>
      <div className="area-links-no-print">
        {entries === null ? (
          <p className="muted" role="status">
            Making links…
          </p>
        ) : (
          <>
            <SkippedAreaList entries={entries} />
            <FullLengthNote entries={entries} />
          </>
        )}
      </div>
      <h2>
        {circleCode} {circleName}: Area Links for CBC Scout
      </h2>
      <p className="muted">Scan your area&apos;s QR code with your phone&apos;s camera, or open its link. It opens the area in CBC Scout.</p>
      <ul className="area-links-list">
        {printable.map(({ areaCode, areaName, url, qrImageUrl }) => (
          <li key={areaCode} className="area-links-entry">
            <h3>{areaName}</h3>
            <img className="area-links-qr" src={qrImageUrl} alt={`QR code for the ${areaName} link`} />
            <p className="area-links-url">
              <a href={url}>{url}</a>
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { fullLengthNote, type AreaLinkEntry } from '../services/areaLinks';
import { clampedIndex, steppedIndex } from '../services/listPosition';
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

function isTypingTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement;
}

/** One area's QR code at a time, large enough for a counter to scan from the screen */
export function AreaQrCodes({ circleCode, circleName, entries, backLabel, onBack }: Props) {
  const linked = useMemo(
    () =>
      (entries ?? []).flatMap(({ areaName, result }) =>
        result.status === 'ok' ? [{ areaName, url: result.link.url }] : []
      ),
    [entries]
  );
  const [index, setIndex] = useState(0);
  // The links are remade when the circle's areas change, and the list can get shorter.
  const shownIndex = clampedIndex(index, linked.length);
  const shown = linked.at(shownIndex);
  const qrImageUrl = useMemo(() => shown && qrCodeDataUrl(shown.url), [shown]);
  const isFirst = shownIndex === 0;
  const isLast = shownIndex === linked.length - 1;

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (isTypingTarget(event.target)) return;
      if (event.key === 'ArrowLeft') setIndex((i) => steppedIndex(i, -1, linked.length));
      if (event.key === 'ArrowRight') setIndex((i) => steppedIndex(i, 1, linked.length));
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [linked.length]);

  return (
    <div className="card">
      <div className="card-header">
        <h2>
          {circleCode} {circleName}: Area QR Codes for CBC Scout
        </h2>
        <button type="button" onClick={onBack}>
          {backLabel}
        </button>
      </div>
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
      {shown && (
        <>
          <p className="muted">Scan your area&apos;s QR code with your phone&apos;s camera. It opens the area in CBC Scout.</p>
          <div className="area-qr-nav">
            <button type="button" disabled={isFirst} onClick={() => setIndex(steppedIndex(shownIndex, -1, linked.length))}>
              Previous
            </button>
            <span className="muted" aria-live="polite">
              Area {shownIndex + 1} of {linked.length}
            </span>
            <button type="button" className="btn-primary" disabled={isLast} onClick={() => setIndex(steppedIndex(shownIndex, 1, linked.length))}>
              Next
            </button>
          </div>
          <div className="area-qr-shown">
            <h3>{shown.areaName}</h3>
            <img className="area-qr-image" src={qrImageUrl} alt={`QR code for the ${shown.areaName} link`} />
            <p className="area-qr-url">
              <a href={shown.url}>{shown.url}</a>
            </p>
          </div>
        </>
      )}
    </div>
  );
}

import { useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import type { BuildAreaLinks } from '../hooks/useAreaLinks';
import { areaLinkCsvRows, areaLinksPlainText, type AreaLinkEntry } from '../services/areaLinks';
import { isoDay } from '../services/countDay';
import { describeError } from '../services/describeError';
import { FullLengthNote } from './AreaQrCodes';
import { csvSafeRows } from './import/workbook';
import { SkippedAreaList } from './SkippedAreaList';

interface Props {
  circleCode: string;
  hasLeaderPhone: boolean;
  isPhoneLeftOut: boolean;
  onPhoneLeftOutChange: (isPhoneLeftOut: boolean) => void;
  buildLinks: BuildAreaLinks;
  onShowQrCodes: () => void;
  /** Lists every area's link below the buttons */
  isListShown?: boolean;
}

interface Outcome {
  message: string;
  skipped: AreaLinkEntry[];
  entries: readonly AreaLinkEntry[];
}

function downloadCsv(circleCode: string, entries: readonly AreaLinkEntry[]): string {
  const fileName = `${circleCode.toLowerCase()}-area-links-${isoDay(new Date())}.csv`;
  const sheet = XLSX.utils.json_to_sheet(csvSafeRows(areaLinkCsvRows(entries)), {
    header: ['Area Code', 'Area Name', 'Link'],
  });
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, 'Area Links');
  XLSX.writeFile(workbook, fileName, { bookType: 'csv' });
  return fileName;
}

function linkCount(count: number): string {
  return `${count} ${count === 1 ? 'link' : 'links'}`;
}

function skippedEntries(entries: readonly AreaLinkEntry[]): AreaLinkEntry[] {
  return entries.filter((entry) => entry.result.status === 'error');
}

function CopyIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="9" y="9" width="13" height="13" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}

export function AreaLinksPanel({
  circleCode,
  hasLeaderPhone,
  isPhoneLeftOut,
  onPhoneLeftOutChange,
  buildLinks,
  onShowQrCodes,
  isListShown = false,
}: Props) {
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [made, setMade] = useState<{ build: BuildAreaLinks; entries: readonly AreaLinkEntry[] } | null>(null);
  // Links made with an older phone choice are not shown; null while the current ones are being made.
  const listed = made?.build === buildLinks ? made.entries : null;

  useEffect(() => {
    if (!isListShown) return;
    let isCurrent = true;
    void buildLinks().then((entries) => {
      if (isCurrent) setMade({ build: buildLinks, entries });
    });
    return () => {
      isCurrent = false;
    };
  }, [isListShown, buildLinks]);

  async function buildWithProgress(): Promise<AreaLinkEntry[]> {
    setOutcome(null);
    setProgress('Making links…');
    try {
      return await buildLinks((doneCount) => setProgress(`Making links: ${doneCount} done…`));
    } finally {
      setProgress(null);
    }
  }

  async function exportCsv() {
    const entries = await buildWithProgress();
    const skipped = skippedEntries(entries);
    const count = entries.length - skipped.length;
    const message =
      count > 0
        ? `Saved ${linkCount(count)} to ${downloadCsv(circleCode, entries)}.`
        : 'No area has a link yet, so no file was saved.';
    setOutcome({ message, skipped, entries });
  }

  async function copyLinks() {
    const entries = await buildWithProgress();
    const skipped = skippedEntries(entries);
    const text = areaLinksPlainText(entries);
    if (!text) {
      setOutcome({ message: 'No area has a link yet, so nothing was copied.', skipped, entries });
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      setOutcome({ message: `Copied ${linkCount(entries.length - skipped.length)}, one area per line.`, skipped, entries });
    } catch (err) {
      // Some browsers allow a copy only right after the click, and making the links can take longer.
      const message =
        err instanceof DOMException && err.name === 'NotAllowedError'
          ? 'The links are ready. Click Copy Links again to copy them.'
          : `Copy failed: ${describeError(err)}`;
      setOutcome({ message, skipped: [], entries: [] });
    }
  }

  return (
    <div className="area-links-panel">
      <p className="muted">
        Every area&apos;s link at once, the same link Share Area makes on the area&apos;s page. Show each area&apos;s QR
        code on your screen for counters to scan, download a CSV file with one row per area, or copy every area&apos;s name and link
        to paste into an email.
      </p>
      {hasLeaderPhone && (
        <label className="share-area-option">
          <input
            type="checkbox"
            checked={isPhoneLeftOut}
            disabled={progress !== null}
            onChange={(e) => onPhoneLeftOutChange(e.target.checked)}
          />
          <span>Leave out phone numbers, for links you post or pass around</span>
        </label>
      )}
      <div className="row-actions">
        <button
          type="button"
          className="btn-primary"
          title="Show each area's name and QR code on your screen, one at a time, for counters to scan"
          disabled={progress !== null}
          onClick={onShowQrCodes}
        >
          Show QR codes
        </button>
        <button
          type="button"
          title="Save a CSV file with one row per area and its CBC Scout link"
          disabled={progress !== null}
          onClick={() => void exportCsv()}
        >
          Download CSV
        </button>
        <button
          type="button"
          className="icon-text-btn"
          title="Copy each area's name and CBC Scout link, one per line, to paste into an email"
          disabled={progress !== null}
          onClick={() => void copyLinks()}
        >
          <CopyIcon />
          Copy Links
        </button>
      </div>
      {progress && (
        <p className="muted" role="status">
          {progress}
        </p>
      )}
      {outcome && (
        <>
          <p className="muted" role="status">
            {outcome.message}
          </p>
          <SkippedAreaList entries={outcome.skipped} />
          <FullLengthNote entries={outcome.entries} />
        </>
      )}
      {isListShown && listed === null && (
        <p className="muted" role="status">
          Making links…
        </p>
      )}
      {listed && <FullLengthNote entries={listed} />}
      {isListShown && listed && (
        <ul className="area-links-text-list">
          {listed.map(({ areaCode, areaName, result }) => (
            <li key={areaCode}>
              <strong>{areaName}</strong>{' '}
              {result.status === 'ok' ? (
                <a href={result.link.url}>{result.link.url}</a>
              ) : (
                <span className="muted">{result.message}</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

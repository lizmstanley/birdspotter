import { useState } from 'react';
import * as XLSX from 'xlsx';
import { areaLinkCsvRows, type AreaLinkEntry } from '../services/areaLinks';
import { isoDay } from '../services/countDay';
import { csvSafeRows } from './import/workbook';
import { SkippedAreaList } from './SkippedAreaList';

interface Props {
  circleCode: string;
  hasLeaderPhone: boolean;
  isPhoneLeftOut: boolean;
  onPhoneLeftOutChange: (isPhoneLeftOut: boolean) => void;
  buildLinks: () => AreaLinkEntry[];
  onPrint: () => void;
}

interface CsvDownload {
  /** Null when no area had a link, so no file was saved */
  fileName: string | null;
  linkCount: number;
  skipped: AreaLinkEntry[];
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

export function AreaLinksCard({ circleCode, hasLeaderPhone, isPhoneLeftOut, onPhoneLeftOutChange, buildLinks, onPrint }: Props) {
  const [download, setDownload] = useState<CsvDownload | null>(null);

  function exportCsv() {
    const entries = buildLinks();
    const skipped = entries.filter((entry) => entry.result.status === 'error');
    const linkCount = entries.length - skipped.length;
    const fileName = linkCount > 0 ? downloadCsv(circleCode, entries) : null;
    setDownload({ fileName, linkCount, skipped });
  }

  return (
    <div className="card area-links-card">
      <h2>Area Links for CBC Scout</h2>
      <p className="muted">
        Every area&apos;s link at once, the same link Share Area makes on the area&apos;s page. Print a sheet with each
        area&apos;s QR code and link, or download a CSV file with one row per area.
      </p>
      {hasLeaderPhone && (
        <label className="share-area-option">
          <input type="checkbox" checked={isPhoneLeftOut} onChange={(e) => onPhoneLeftOutChange(e.target.checked)} />
          <span>Leave out phone numbers, for a sheet or file you post or pass around</span>
        </label>
      )}
      <div className="row-actions">
        <button type="button" className="btn-primary" onClick={onPrint}>
          Print Links
        </button>
        <button type="button" onClick={exportCsv}>
          Download CSV
        </button>
      </div>
      {download && (
        <>
          <p className="muted">
            {download.fileName
              ? `Saved ${download.linkCount} ${download.linkCount === 1 ? 'link' : 'links'} to ${download.fileName}.`
              : 'No area has a link yet, so no file was saved.'}
          </p>
          <SkippedAreaList entries={download.skipped} />
        </>
      )}
    </div>
  );
}

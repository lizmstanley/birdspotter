import { useRef, useState, type ChangeEvent } from 'react';
import { fetchAudubonAreas } from '../../services/audubonSectors.ts';
import { describeError } from '../../services/describeError.ts';
import { parseBoundaryFile, type ParsedAreaBoundary } from '../../services/kmlParser.ts';

interface AreaImportBarProps {
  readonly activeCode: string;
  /** Saved outlines and places together */
  readonly importCount: number;
  readonly setStatus: (message: string | null) => void;
  readonly onImportBoundaries?: (boundaries: ParsedAreaBoundary[]) => Promise<{ saved: number }>;
  readonly onClearBoundaries?: () => Promise<void>;
}

export function AreaImportBar({
  activeCode,
  importCount,
  setStatus,
  onImportBoundaries,
  onClearBoundaries,
}: AreaImportBarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isFetchingAudubon, setIsFetchingAudubon] = useState(false);

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatus(null);
    try {
      const parsed = await parseBoundaryFile(file);
      if (parsed.length === 0) {
        setStatus('No polygons, lines, or points found in that file.');
        return;
      }
      if (!onImportBoundaries) return;
      const res = await onImportBoundaries(parsed);
      setStatus(
        `Imported ${res.saved} area boundaries and places for ${activeCode} from ${file.name}. Hover any area to highlight it, or click to view its assigned counters.`
      );
    } catch (err) {
      setStatus(`KML/KMZ import error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleAudubonImport() {
    if (!onImportBoundaries) return;
    setStatus(`Loading area outlines for ${activeCode} from Audubon...`);
    setIsFetchingAudubon(true);
    try {
      const parsed = await fetchAudubonAreas(activeCode);
      if (parsed.length === 0) {
        setStatus(`Audubon has no area outlines for ${activeCode}. Nothing changed.`);
        return;
      }
      const res = await onImportBoundaries(parsed);
      setStatus(
        `Imported ${res.saved} areas for ${activeCode} from Audubon. Hover any area to highlight it, or click to view its assigned counters.`
      );
    } catch (err) {
      setStatus(`Audubon import error: ${describeError(err)}`);
    } finally {
      setIsFetchingAudubon(false);
    }
  }

  return (
    <div className="toolbar-group" role="group" aria-label="Areas">
      <span className="toolbar-label">Areas</span>
      <input
        ref={fileInputRef}
        type="file"
        accept=".kml,.kmz,.geojson,.json"
        style={{ display: 'none' }}
        onChange={(e) => void handleFileChange(e)}
      />
      <button
        type="button"
        title="Add area outlines from a KML, KMZ, or GeoJSON file, for example one exported from Google My Maps. The app can't draw areas itself."
        disabled={isFetchingAudubon}
        onClick={() => fileInputRef.current?.click()}
      >
        Import KML / KMZ / GeoJSON
      </button>
      <button
        type="button"
        title="Add the area outlines your count entered on its Audubon circle page. An area with the same code gets Audubon's outline and name; other areas stay."
        disabled={isFetchingAudubon}
        onClick={() => void handleAudubonImport()}
      >
        Import from Audubon
      </button>
      {importCount > 0 && onClearBoundaries && (
        <button
          type="button"
          title="Remove all imported area outlines and places from the map. Your areas and people stay."
          disabled={isFetchingAudubon}
          onClick={() => void onClearBoundaries()}
        >
          Clear Areas ({importCount})
        </button>
      )}
    </div>
  );
}

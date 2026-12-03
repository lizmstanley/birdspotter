import { useRef, type ChangeEvent } from 'react';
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
        onClick={() => fileInputRef.current?.click()}
      >
        Import KML / KMZ / GeoJSON
      </button>
      {importCount > 0 && onClearBoundaries && (
        <button
          type="button"
          title="Remove all imported area outlines and places from the map. Your areas and people stay."
          onClick={() => void onClearBoundaries()}
        >
          Clear Areas ({importCount})
        </button>
      )}
    </div>
  );
}

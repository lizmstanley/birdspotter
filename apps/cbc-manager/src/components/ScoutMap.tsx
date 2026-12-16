import { useState } from 'react';
import 'maplibre-gl/dist/maplibre-gl.css';
import { CBC_CIRCLE_RADIUS_MILES } from '../services/cbcCircle';
import { EbirdControls } from './map/EbirdControls';
import { HotspotsTable, SightingsTable } from './map/EbirdTables';
import { downloadMapKml } from './map/kmlExport';
import { LayerLegend } from './map/LayerLegend';
import { ScoutPanel } from './map/ScoutPanel';
import type { ScoutedCircleDraft } from './map/types';
import { useCircleLayer } from './map/useCircleLayer';
import { useEbirdData } from './map/useEbirdData';
import { useEbirdMarkers } from './map/useEbirdMarkers';
import { useMapClick } from './map/useMapClick';
import { useMapInstance } from './map/useMapInstance';
import { useScouting } from './map/useScouting';

export interface ScoutMapProps {
  /** Where the map opens before anything is scouted. Nothing is drawn there. */
  startLat: number;
  startLng: number;
  onSaveScoutedCircle?: (circle: ScoutedCircleDraft) => Promise<boolean>;
  /** The compiler's eBird API key, the same for every circle. Empty when none is saved. */
  ebirdApiKey: string;
}

export function ScoutMap({ startLat, startLng, onSaveScoutedCircle, ebirdApiKey }: ScoutMapProps) {
  const [showHotspots, setShowHotspots] = useState(true);
  const [showSightings, setShowSightings] = useState(true);
  const [showNotableSightings, setShowNotableSightings] = useState(true);
  const [showInatSightings, setShowInatSightings] = useState(true);
  const [status, setStatus] = useState<string | null>(null);

  const ebird = useEbirdData({ ebirdApiKey, setStatus });
  const scouting = useScouting({ setStatus, clearEbirdResults: ebird.clear });
  const { target } = scouting;
  const hotspotRows = ebird.hotspots.map((h) => ({ ...h, area: null }));
  const sightingRows = ebird.sightings.map((s) => ({ ...s, area: null }));
  const notableSightingRows = ebird.notableSightings.map((s) => ({ ...s, area: null }));

  const { containerRef, mapRef, markerRef, mapReady } = useMapInstance({
    centerLat: startLat,
    centerLng: startLng,
    onPinDragged: scouting.movePin,
    onMapNotice: setStatus,
  });

  useCircleLayer({
    mapRef,
    markerRef,
    mapReady,
    lat: target?.lat ?? startLat,
    lng: target?.lng ?? startLng,
    radiusMiles: CBC_CIRCLE_RADIUS_MILES,
    isCircleShown: target !== null,
  });

  useMapClick({ mapRef, mapReady, onClick: scouting.scoutClickedPoint });

  useEbirdMarkers({
    mapRef,
    mapReady,
    hotspots: ebird.hotspots,
    sightings: ebird.sightings,
    notableSightings: ebird.notableSightings,
    inatSightings: ebird.inatSightings,
    showHotspots,
    showSightings,
    showNotableSightings,
    showInatSightings,
  });

  function exportKml() {
    if (!target) return;
    downloadMapKml(target.code, {
      title: `${target.code} — ${target.name}`,
      circle: { lat: target.lat, lng: target.lng, radiusMiles: CBC_CIRCLE_RADIUS_MILES },
      areas: [],
      places: [],
      notCountedAreaCodes: [],
      hotspots: showHotspots ? hotspotRows : [],
      sightings: showSightings ? sightingRows : [],
      notableSightings: showNotableSightings ? notableSightingRows : [],
    });
  }

  return (
    <div className="stack">
      <ScoutPanel scouting={scouting} onSaveScoutedCircle={onSaveScoutedCircle} />

      <div className="card">
        <div className="card-header">
          <div>
            {target ? (
              <>
                <h2>
                  {target.code} — {target.name}
                </h2>
                <p className="muted">
                  Center: <code>{target.lat.toFixed(4)}, {target.lng.toFixed(4)}</code> ({CBC_CIRCLE_RADIUS_MILES * 2}-mile diameter)
                </p>
              </>
            ) : (
              <>
                <h2>Circle Scout</h2>
                <p className="muted">Click the map to place a 15-mile circle, or search for a circle, town, or coordinates above.</p>
              </>
            )}
          </div>
        </div>

        <div className="map-toolbar">
          {target && (
            <EbirdControls
              hasKey={Boolean(ebirdApiKey)}
              backDays={ebird.backDays}
              isBusy={ebird.isBusy}
              onBackDaysChange={ebird.setBackDays}
              onLoad={() => void ebird.load(target.code, target.lat, target.lng, CBC_CIRCLE_RADIUS_MILES)}
            />
          )}

          <button
            type="button"
            className="toolbar-end"
            disabled={!target}
            title="Download the scouted circle, with the eBird hotspots and sightings turned on below, as a KML file for Google Earth or My Maps"
            onClick={exportKml}
          >
            Export Map as KML
          </button>
        </div>

        <LayerLegend
          hotspotCount={ebird.hotspots.length}
          sightingCount={ebird.sightings.length}
          notableSightingCount={ebird.notableSightings.length}
          inatSightingCount={ebird.inatSightings.length}
          hotspots={{ isShown: showHotspots, toggle: () => setShowHotspots((v) => !v) }}
          sightings={{ isShown: showSightings, toggle: () => setShowSightings((v) => !v) }}
          notableSightings={{ isShown: showNotableSightings, toggle: () => setShowNotableSightings((v) => !v) }}
          inatSightings={{ isShown: showInatSightings, toggle: () => setShowInatSightings((v) => !v) }}
        />

        {status && <p className="status-banner">{status}</p>}

        <div ref={containerRef} className="map-container" />
      </div>

      {target && notableSightingRows.length > 0 && (
        <SightingsTable circleCode={target.code} rows={notableSightingRows} hasAreas={false} isNotable />
      )}
      {target && sightingRows.length > 0 && (
        <SightingsTable circleCode={target.code} rows={sightingRows} hasAreas={false} isNotable={false} />
      )}
      {target && hotspotRows.length > 0 && (
        <HotspotsTable circleCode={target.code} rows={hotspotRows} hasAreas={false} />
      )}
    </div>
  );
}

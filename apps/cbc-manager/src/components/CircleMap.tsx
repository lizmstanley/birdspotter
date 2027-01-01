import { useMemo, useState } from 'react';
import 'maplibre-gl/dist/maplibre-gl.css';
import { findAreaAt, isPlacePoint } from '../services/areaLookup';
import { CBC_CIRCLE_RADIUS_MILES } from '../services/cbcCircle';
import type { ParsedAreaBoundary } from '../services/kmlParser';
import { AreaImportBar } from './map/AreaImportBar';
import { excludeNotCounted } from './map/areaFeatures';
import { EbirdControls } from './map/EbirdControls';
import { HotspotsTable, SightingsTable } from './map/EbirdTables';
import { downloadMapKml, downloadOnxKml } from './map/kmlExport';
import { LayerLegend } from './map/LayerLegend';
import type { AreaBoundaryItem } from './map/types';
import { useAreaLayer } from './map/useAreaLayer';
import { useCircleLayer } from './map/useCircleLayer';
import { useEbirdData } from './map/useEbirdData';
import { useEbirdMarkers } from './map/useEbirdMarkers';
import { useMapInstance } from './map/useMapInstance';
import { WebsiteMapCard } from './map/WebsiteMapCard';
import { usePlaceMarkers } from './map/usePlaceMarkers';

export type { AreaBoundaryItem };

export interface CircleMapProps {
  activeCode: string;
  activeName: string;
  centerLat: number;
  centerLng: number;
  radiusMiles?: number;
  areaBoundaries?: AreaBoundaryItem[];
  areaParticipantCounts?: Record<string, number>;
  notCountedAreaCodes?: string[];
  onSelectArea?: (areaCode: string, label?: string | null) => void;
  onImportBoundaries?: (boundaries: ParsedAreaBoundary[]) => Promise<{ saved: number }>;
  onClearBoundaries?: () => Promise<void>;
  /** The compiler's eBird API key, the same for every circle. Empty when none is saved. */
  ebirdApiKey: string;
  /** Opens every area's CBC Scout link. Absent when the circle has no areas. */
  onShareAreaLinks?: () => void;
}

export function CircleMap({
  activeCode,
  activeName,
  centerLat,
  centerLng,
  radiusMiles = CBC_CIRCLE_RADIUS_MILES,
  areaBoundaries = [],
  areaParticipantCounts = {},
  notCountedAreaCodes = [],
  onSelectArea,
  onImportBoundaries,
  onClearBoundaries,
  ebirdApiKey,
  onShareAreaLinks,
}: CircleMapProps) {
  const [showCircleOverlay, setShowCircleOverlay] = useState(true);
  const [showAreas, setShowAreas] = useState(true);
  const [showHotspots, setShowHotspots] = useState(true);
  const [showSightings, setShowSightings] = useState(true);
  const [showNotableSightings, setShowNotableSightings] = useState(true);
  const [showInatSightings, setShowInatSightings] = useState(true);
  const [status, setStatus] = useState<string | null>(null);

  const ebird = useEbirdData({ ebirdApiKey, setStatus });

  const outlines = useMemo(() => areaBoundaries.filter((b) => !isPlacePoint(b)), [areaBoundaries]);
  const places = useMemo(() => areaBoundaries.filter(isPlacePoint), [areaBoundaries]);
  // An area marked Not Counted never claims a spot.
  const areaOutlines = useMemo(
    () => excludeNotCounted(outlines, notCountedAreaCodes),
    [outlines, notCountedAreaCodes]
  );
  const hasAreas = areaOutlines.length > 0;
  const hotspotRows = useMemo(
    () => ebird.hotspots.map((h) => ({ ...h, area: findAreaAt(areaOutlines, h.lng, h.lat) })),
    [ebird.hotspots, areaOutlines]
  );
  const sightingRows = useMemo(
    () => ebird.sightings.map((s) => ({ ...s, area: findAreaAt(areaOutlines, s.lng, s.lat) })),
    [ebird.sightings, areaOutlines]
  );
  const notableSightingRows = useMemo(
    () => ebird.notableSightings.map((s) => ({ ...s, area: findAreaAt(areaOutlines, s.lng, s.lat) })),
    [ebird.notableSightings, areaOutlines]
  );

  function exportKml() {
    downloadMapKml(activeCode, {
      title: `${activeCode} — ${activeName}`,
      circle: showCircleOverlay ? { lat: centerLat, lng: centerLng, radiusMiles } : null,
      areas: showAreas ? outlines : [],
      places: showAreas ? places : [],
      notCountedAreaCodes,
      hotspots: showHotspots ? hotspotRows : [],
      sightings: showSightings ? sightingRows : [],
      notableSightings: showNotableSightings ? notableSightingRows : [],
    });
  }

  function exportOnxKml() {
    downloadOnxKml(activeCode, {
      title: `${activeCode} — ${activeName}`,
      circle: showCircleOverlay ? { lat: centerLat, lng: centerLng, radiusMiles } : null,
      areas: showAreas ? outlines : [],
      places: showAreas ? places : [],
      notCountedAreaCodes,
    });
  }

  const { containerRef, mapRef, markerRef, mapReady } = useMapInstance({
    centerLat,
    centerLng,
    onMapNotice: setStatus,
  });

  useCircleLayer({
    mapRef,
    markerRef,
    mapReady,
    lat: centerLat,
    lng: centerLng,
    radiusMiles,
    isCircleShown: showCircleOverlay,
  });

  const hoveredArea = useAreaLayer({
    mapRef,
    mapReady,
    areaBoundaries: outlines,
    areaParticipantCounts,
    notCountedAreaCodes,
    isHidden: !showAreas,
    onSelectArea,
  });

  usePlaceMarkers({ mapRef, mapReady, places, isHidden: !showAreas });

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

  return (
    <div className="stack">
      <div className="card">
        <div className="card-header">
          <div>
            <h2>
              {activeCode} — {activeName}
            </h2>
            <p className="muted">
              Center: <code>{centerLat.toFixed(4)}, {centerLng.toFixed(4)}</code> ({radiusMiles * 2}-mile diameter)
              <span
                className={`hover-pill${hoveredArea ? ' is-visible' : ''}`}
                aria-hidden={!hoveredArea}
                title={hoveredArea ?? undefined}
              >
                Hovering: <strong>{hoveredArea ?? ''}</strong> (click to open)
              </span>
            </p>
            {outlines.length > 0 && (
              <p className="muted">Hover an area to highlight it. Click one to see its assigned counters.</p>
            )}
          </div>
        </div>

        <div className="map-toolbar">
          <EbirdControls
            hasKey={Boolean(ebirdApiKey)}
            backDays={ebird.backDays}
            isBusy={ebird.isBusy}
            onBackDaysChange={ebird.setBackDays}
            onLoad={() => void ebird.load(activeCode, centerLat, centerLng, radiusMiles)}
          />

          <AreaImportBar
            activeCode={activeCode}
            importCount={areaBoundaries.length}
            setStatus={setStatus}
            onImportBoundaries={onImportBoundaries}
            onClearBoundaries={onClearBoundaries}
          />

          <div className="toolbar-group toolbar-end">
            <button
              type="button"
              title="Download the layers turned on below, with eBird hotspots and sightings, as a KML file for Google Earth or My Maps"
              onClick={exportKml}
            >
              Export Map as KML
            </button>
            <button
              type="button"
              disabled={!showCircleOverlay && !(showAreas && areaBoundaries.length > 0)}
              title="Download the circle, areas, and places turned on below as a KML file for onX Hunt. Import it on the onX Hunt Web Map; the phone app can't open KML."
              onClick={exportOnxKml}
            >
              Export for onX Hunt
            </button>
          </div>
        </div>

        <LayerLegend
          hotspotCount={ebird.hotspots.length}
          sightingCount={ebird.sightings.length}
          notableSightingCount={ebird.notableSightings.length}
          inatSightingCount={ebird.inatSightings.length}
          savedCircle={{
            areaCount: outlines.length,
            circle: { isShown: showCircleOverlay, toggle: () => setShowCircleOverlay((v) => !v) },
            areas: { isShown: showAreas, toggle: () => setShowAreas((v) => !v) },
          }}
          hotspots={{ isShown: showHotspots, toggle: () => setShowHotspots((v) => !v) }}
          sightings={{ isShown: showSightings, toggle: () => setShowSightings((v) => !v) }}
          notableSightings={{ isShown: showNotableSightings, toggle: () => setShowNotableSightings((v) => !v) }}
          inatSightings={{ isShown: showInatSightings, toggle: () => setShowInatSightings((v) => !v) }}
        />

        {status && <p className="status-banner">{status}</p>}

        <div ref={containerRef} className="map-container" />
      </div>

      <section className="stack share-map" aria-labelledby="share-map-title">
        <h2 id="share-map-title" className="share-map-title">
          Share map
        </h2>
        {onShareAreaLinks && (
          <div className="card">
            <h2>Area Links for CBC Scout</h2>
            <p className="muted">
              Every area&apos;s CBC Scout link in one place, to show as QR codes on your screen, download, or copy into an email to your counters.
            </p>
            <div className="row-actions">
              <button
                type="button"
                className="btn-primary"
                title="Open every area's CBC Scout link, to show QR codes, download a CSV file, or copy the links"
                onClick={onShareAreaLinks}
              >
                Share area links
              </button>
            </div>
          </div>
        )}
        <WebsiteMapCard
          circleCode={activeCode}
          circleName={activeName}
          circle={{ lat: centerLat, lng: centerLng, radiusMiles }}
          areas={outlines}
          notCountedAreaCodes={notCountedAreaCodes}
          ebird={
            ebird.fetchedAt === null
              ? null
              : {
                  hotspots: ebird.hotspots,
                  sightings: ebird.sightings,
                  notableSightings: ebird.notableSightings,
                  fetchedAt: ebird.fetchedAt,
                }
          }
          hasKey={Boolean(ebirdApiKey)}
          inat={
            ebird.inatFetchedAt === null ? null : { sightings: ebird.inatSightings, fetchedAt: ebird.inatFetchedAt }
          }
        />
      </section>

      {notableSightingRows.length > 0 && (
        <SightingsTable circleCode={activeCode} rows={notableSightingRows} hasAreas={hasAreas} isNotable />
      )}
      {sightingRows.length > 0 && (
        <SightingsTable circleCode={activeCode} rows={sightingRows} hasAreas={hasAreas} isNotable={false} />
      )}
      {hotspotRows.length > 0 && (
        <HotspotsTable circleCode={activeCode} rows={hotspotRows} hasAreas={hasAreas} />
      )}
    </div>
  );
}

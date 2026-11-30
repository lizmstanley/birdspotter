import { useEffect, useMemo, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { Feature, FeatureCollection, GeoJSON, Polygon } from 'geojson';
import { BirdingMap, showStartView, type ReadyMap } from '@birdspotter/birding-core/BirdingMap.tsx';
import type { DistanceUnit } from '@birdspotter/birding-core/distanceUnit.ts';
import { MapFrame } from '@birdspotter/birding-core/LayoutFrames.tsx';
import type { LiveLocation } from '@birdspotter/birding-core/locationTracking.ts';
import type { MapLayout } from '@birdspotter/birding-core/mapLayout.ts';
import type { MapLook } from '@birdspotter/birding-core/settings.ts';
import type { KeyValueStorage } from '@birdspotter/birding-core/storage.ts';
import type { NearbyData } from '@birdspotter/birding-core/useNearbyData.ts';
import { addCircleLayers, CIRCLE_SOURCE } from '@birdspotter/cbc-manager/components/map/mapLayers.ts';
import type { AreaLinkData, AreaOutlineGeometry } from '@birdspotter/cbc-manager/services/areaLink.ts';
import { areaName } from './areaName.ts';
import { areaPausePrompt, isCountArea, shouldPauseOnOutside, type PromptDismissal } from './areaPause.ts';
import { AreaPauseAlert } from './AreaPauseAlert.tsx';
import { outlineBox } from './areaOutline.ts';
import { countCircle } from './areaRegion.ts';
import { areaStatusAt, areaStatusText, isInsideStatus, type AreaStatus } from './areaStatus.ts';
import { resultsEmailFor } from './resultsEmail.ts';
import { addRouteLayers, ROUTE_SOURCE, routeFeatures } from './routeLayers.ts';
import type { SavedArea } from './savedAreas.ts';
import { SessionPanel, STOP_QUESTION } from './SessionPanel.tsx';
import { sessionStretches } from './sessionStretches.ts';
import { useCountSession } from './useCountSession.ts';
import { useSettledAreaStatus } from './useSettledAreaStatus.ts';

const AREA_SOURCE = 'scout-area';
const AREA_COLOR = '#15803d';
const FIT_PADDING_PX = 40;
const NOTHING: FeatureCollection = { type: 'FeatureCollection', features: [] };

function addAreaLayers(map: maplibregl.Map): void {
  map.addSource(AREA_SOURCE, { type: 'geojson', data: NOTHING });
  map.addLayer({
    id: `${AREA_SOURCE}-fill`,
    type: 'fill',
    source: AREA_SOURCE,
    paint: { 'fill-color': AREA_COLOR, 'fill-opacity': 0.15 },
  });
  map.addLayer({
    id: `${AREA_SOURCE}-line`,
    type: 'line',
    source: AREA_SOURCE,
    paint: { 'line-color': AREA_COLOR, 'line-width': 3 },
  });
}

function addScoutLayers(map: maplibregl.Map): void {
  addCircleLayers(map);
  addAreaLayers(map);
  addRouteLayers(map);
}

function outlineBounds(outline: AreaOutlineGeometry): maplibregl.LngLatBounds {
  const { west, south, east, north } = outlineBox(outline);
  return new maplibregl.LngLatBounds([west, south], [east, north]);
}

function setSourceData(map: maplibregl.Map, sourceId: string, data: GeoJSON): void {
  const source = map.getSource(sourceId);
  if (source instanceof maplibregl.GeoJSONSource) source.setData(data);
}

interface ScoutMapProps {
  readonly area: AreaLinkData | null;
  /** Searched for the area the count started in, which may no longer be the active one. */
  readonly savedAreas: readonly SavedArea[];
  readonly live: LiveLocation;
  /** The eBird data the lists show, kept to the area as they keep it. */
  readonly data: NearbyData;
  /** Receives the map's location control once the map has loaded, and null when the map is removed. */
  readonly onLocationControl: (control: maplibregl.GeolocateControl | null) => void;
  readonly storage: KeyValueStorage | null;
  /** Buzzes or beeps when the counter's settled status changes. */
  readonly isEdgeCueOn: boolean;
  readonly setError: (message: string | null) => void;
  readonly setNotice: (message: string | null) => void;
  readonly distanceUnit: DistanceUnit;
  readonly mapLook: MapLook;
  readonly layout: MapLayout;
  readonly onLayoutChange: (layout: MapLayout) => void;
}

/** @returns the location line's text and whether it is an error, or null when there is nothing to say */
function locationLine(
  live: LiveLocation,
  area: AreaLinkData | null,
  circle: Feature<Polygon> | null,
  settled: AreaStatus | null
): { readonly text: string; readonly isError: boolean } | null {
  if (live.error) return { text: live.error, isError: true };
  if (!area || !circle || !live.isTracking) return null;
  if (settled) return { text: areaStatusText(settled), isError: false };
  if (!live.position) return { text: 'Finding your location…', isError: false };
  // Until a fix is good enough to settle on, the line shows the latest one.
  const [lng, lat] = live.position;
  return { text: areaStatusText(areaStatusAt(area, circle, lng, lat)), isError: false };
}

/**
 * Shows the area's circle and outline, zoomed to the outline, the person's live location, the count's route, and the
 * eBird places; with no area, the start view, the location, the route, and the places.
 */
export function ScoutMap({
  area,
  savedAreas,
  live,
  data,
  onLocationControl,
  storage,
  isEdgeCueOn,
  setError,
  setNotice,
  distanceUnit,
  mapLook,
  layout,
  onLayoutChange,
}: ScoutMapProps) {
  const [ready, setReady] = useState<ReadyMap | null>(null);
  const circle = useMemo(() => (area ? countCircle(area) : null), [area]);
  const locationControl = ready?.locationControl ?? null;
  const count = useCountSession({ control: locationControl, storage, setError });
  const isInCountArea = isCountArea(count.session, area);
  const { session, pauseOnLeave } = count;
  const settled = useSettledAreaStatus({
    control: locationControl,
    area,
    circle,
    isTracking: live.isTracking,
    isCueOn: isEdgeCueOn,
    onOutside: (since, arrival) => {
      if (isInCountArea && shouldPauseOnOutside(session, arrival)) pauseOnLeave(since);
    },
  });
  const countAreaStatus = isInCountArea ? settled : null;
  const [dismissed, setDismissed] = useState<PromptDismissal | null>(null);
  const prompt = areaPausePrompt(count.session, countAreaStatus, dismissed);
  const line = locationLine(live, area, circle, settled);
  const stretches = useMemo(() => (count.session ? sessionStretches(count.session) : []), [count.session]);

  function dismissPrompt(): void {
    const pauseStart = count.session?.pauses.at(-1)?.start;
    if (prompt && pauseStart !== undefined) setDismissed({ pauseStart, prompt });
  }

  function stopFromAlert(): void {
    if (window.confirm(STOP_QUESTION)) count.stop();
  }

  function resume(): void {
    const isOutside = countAreaStatus !== null && !isInsideStatus(countAreaStatus);
    const question = 'You are outside your area. Resume the count here? Hours and distance outside it add to its effort.';
    if (!isOutside) count.resume();
    else if (window.confirm(question)) count.resumeOutside();
  }

  const isBackInCountArea = countAreaStatus !== null && isInsideStatus(countAreaStatus);
  const isCountingOutside = count.session?.isCountingOutside ?? false;
  const { endCountingOutside } = count;
  useEffect(() => {
    if (isBackInCountArea && isCountingOutside) endCountingOutside();
  }, [isBackInCountArea, isCountingOutside, endCountingOutside]);

  useEffect(() => {
    onLocationControl(locationControl);
    return () => onLocationControl(null);
  }, [locationControl, onLocationControl]);

  const readyMap = ready?.map ?? null;
  useEffect(() => {
    if (!readyMap) return;
    setSourceData(readyMap, CIRCLE_SOURCE, circle ?? NOTHING);
    setSourceData(readyMap, AREA_SOURCE, area?.outline ?? NOTHING);
    if (area) readyMap.fitBounds(outlineBounds(area.outline), { padding: FIT_PADDING_PX });
    else showStartView(readyMap);
  }, [readyMap, area, circle]);

  useEffect(() => {
    if (readyMap) setSourceData(readyMap, ROUTE_SOURCE, routeFeatures(stretches));
  }, [readyMap, stretches]);

  return (
    <>
      {line && (
        <p className={line.isError ? 'scout-location scout-location-error' : 'scout-location'} role="status">
          {line.text}
        </p>
      )}
      <MapFrame layout={layout} onLayoutChange={onLayoutChange} look={mapLook}>
        <BirdingMap
          addLayers={addScoutLayers}
          onReady={setReady}
          data={data}
          origin={live.position}
          distanceUnit={distanceUnit}
        />
      </MapFrame>
      <SessionPanel
        session={count.session}
        stretches={stretches}
        isScreenLockable={count.isScreenLockable}
        isLocationOff={ready !== null && !live.isTracking && live.error === null}
        onStart={() =>
          count.start(
            area ? { name: areaName(area), code: area.areaCode, circleCode: area.circleCode } : null,
            settled !== null && !isInsideStatus(settled)
          )
        }
        onStop={count.stop}
        onPause={count.pause}
        onResume={resume}
        onDiscard={count.discard}
        onSetMode={count.setStretchMode}
        onSetModeFromNow={count.setModeFromNow}
        onSetParticipants={count.setParticipants}
        setError={setError}
        setNotice={setNotice}
        distanceUnit={distanceUnit}
        mapLook={mapLook}
        resultsEmail={count.session ? resultsEmailFor(count.session, savedAreas) : null}
      />
      {prompt && (
        <AreaPauseAlert prompt={prompt} onKeepPaused={dismissPrompt} onResume={count.resume} onStop={stopFromAlert} />
      )}
    </>
  );
}

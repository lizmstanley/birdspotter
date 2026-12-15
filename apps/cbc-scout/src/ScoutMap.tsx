import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import * as maplibregl from 'maplibre-gl';
import type { FeatureCollection, GeoJSON } from 'geojson';
import { BirdingMap, showStartView, type ReadyMap } from '@birdspotter/birding-core/BirdingMap.tsx';
import type { DistanceUnit } from '@birdspotter/birding-core/distanceUnit.ts';
import { PinIcon } from '@birdspotter/birding-core/icons.tsx';
import type { InatSighting } from '@birdspotter/birding-core/inaturalist.ts';
import { MapFrame } from '@birdspotter/birding-core/LayoutFrames.tsx';
import { LocationMessage } from '@birdspotter/birding-core/LocationMessage.tsx';
import type { LiveLocation } from '@birdspotter/birding-core/locationTracking.ts';
import type { MapLayout } from '@birdspotter/birding-core/mapLayout.ts';
import type { MapLook } from '@birdspotter/birding-core/settings.ts';
import type { KeyValueStorage } from '@birdspotter/birding-core/storage.ts';
import type { NearbyData } from '@birdspotter/birding-core/useNearbyData.ts';
import { addCircleLayers, CIRCLE_SOURCE } from '@birdspotter/cbc-manager/components/map/mapLayers.ts';
import type { AreaOutlineGeometry } from '@birdspotter/cbc-manager/services/areaLink.ts';
import { areaPausePrompt, isCountArea, shouldPauseOnOutside, type PromptDismissal } from './areaPause.ts';
import { AreaPauseAlert } from './AreaPauseAlert.tsx';
import { outlineBox } from './areaOutline.ts';
import { countCircle } from './areaRegion.ts';
import { effortShareFor } from './countEffortShare.ts';
import { isInsideStatus } from './areaStatus.ts';
import { isRecording } from './countSession.ts';
import { locationLine } from './locationLine.ts';
import type { MicrohabitatSpot } from './microhabitats.ts';
import { addRouteLayers, ROUTE_SOURCE, routeFeatures, setRouteShown } from './routeLayers.ts';
import { entryCircleCenter, sessionAreaFor, type SavedEntry } from './savedAreas.ts';
import { SessionPanel, STOP_QUESTION } from './SessionPanel.tsx';
import { sessionStretches } from './sessionStretches.ts';
import { addSpotLayers, handleSpotTaps, SPOT_SOURCE, spotFeatures } from './spotLayers.ts';
import { SpotPopup } from './SpotPopup.tsx';
import { holdCamera } from './stillCamera.ts';
import { useCountSession } from './useCountSession.ts';
import { useSettledAreaStatus } from './useSettledAreaStatus.ts';

const AREA_SOURCE = 'scout-area';
const AREA_COLOR = '#15803d';
const FIT_PADDING_PX = 40;
const POPUP_MAX_WIDTH = '280px';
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
  addSpotLayers(map);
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
  readonly active: SavedEntry | null;
  /** Searched for the area the count started in, which may no longer be the active one. */
  readonly savedAreas: readonly SavedEntry[];
  readonly live: LiveLocation;
  /** The eBird data the lists show, kept to the area as they keep it. */
  readonly data: NearbyData;
  /** The iNaturalist sightings the lists show. */
  readonly inatSightings: readonly InatSighting[];
  /** Receives the map's location control once the map has loaded, and null when the map is removed. */
  readonly onLocationControl: (control: maplibregl.GeolocateControl | null) => void;
  readonly storage: KeyValueStorage | null;
  /** Buzzes or beeps when the counter's settled status changes. */
  readonly isEdgeCueOn: boolean;
  /** Off hides the count bar and pauses a running count, so nothing records out of sight. */
  readonly isEffortTrackingOn: boolean;
  readonly isRouteShown: boolean;
  /** The habitat spots to show: the area's, or the whole circle's with no area. */
  readonly habitatSpots: readonly MicrohabitatSpot[];
  /** Opens the spot's row in the Habitats tab, from its popup. */
  readonly onOpenSpotRow: (spotId: string) => void;
  /** Off hides the dot, its accuracy circle, and the location button, and holds the map still; location keeps running. */
  readonly isLocationShown: boolean;
  readonly setError: (message: string | null) => void;
  readonly setNotice: (message: string | null) => void;
  readonly distanceUnit: DistanceUnit;
  readonly mapLook: MapLook;
  readonly layout: MapLayout;
  readonly onLayoutChange: (layout: MapLayout) => void;
  readonly lists: ReactNode;
}

/**
 * Shows the area's circle and outline, zoomed to the outline, the person's live location, the count's route, and the
 * eBird and iNaturalist places, and any habitat spots: the area's, or the whole circle's with no area. A circle with no area shows zoomed to the circle; with neither, the map shows the start view.
 */
export function ScoutMap({
  active,
  savedAreas,
  live,
  data,
  inatSightings,
  onLocationControl,
  storage,
  isEdgeCueOn,
  isEffortTrackingOn,
  isRouteShown,
  habitatSpots,
  onOpenSpotRow,
  isLocationShown,
  setError,
  setNotice,
  distanceUnit,
  mapLook,
  layout,
  onLayoutChange,
  lists,
}: ScoutMapProps) {
  const [ready, setReady] = useState<ReadyMap | null>(null);
  const area = active?.kind === 'area' ? active.data : null;
  const circleCenter = active ? entryCircleCenter(active) : null;
  const circle = useMemo(() => (circleCenter ? countCircle(circleCenter) : null), [circleCenter]);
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
      if (isEffortTrackingOn && isInCountArea && shouldPauseOnOutside(session, arrival)) pauseOnLeave(since);
    },
  });
  const countAreaStatus = isInCountArea ? settled : null;
  const [dismissed, setDismissed] = useState<PromptDismissal | null>(null);
  const prompt = isEffortTrackingOn ? areaPausePrompt(count.session, countAreaStatus, dismissed) : null;
  const line = locationLine(live, area, circle, settled);
  const stretches = useMemo(() => (count.session ? sessionStretches(count.session) : []), [count.session]);
  const sessionArea = active ? sessionAreaFor(active) : null;
  const [pickedSpotId, setPickedSpotId] = useState<string | null>(null);
  const pickedSpot = habitatSpots.find((spot) => spot.id === pickedSpotId) ?? null;
  // Hiding the spots, or a new file without the picked one, closes its popup.
  if (pickedSpotId !== null && !pickedSpot) setPickedSpotId(null);
  const [spotPopupNode] = useState(() => document.createElement('div'));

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

  const isCountRecording = isRecording(count.session);
  const { pause } = count;
  useEffect(() => {
    if (!isEffortTrackingOn && isCountRecording) pause();
  }, [isEffortTrackingOn, isCountRecording, pause]);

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
    const shown = area?.outline ?? circle?.geometry;
    if (shown) readyMap.fitBounds(outlineBounds(shown), { padding: FIT_PADDING_PX });
    else showStartView(readyMap);
  }, [readyMap, area, circle]);

  useEffect(() => {
    if (!readyMap) return;
    setRouteShown(readyMap, isRouteShown);
    if (isRouteShown) setSourceData(readyMap, ROUTE_SOURCE, routeFeatures(stretches));
  }, [readyMap, stretches, isRouteShown]);

  useEffect(() => {
    if (readyMap) setSourceData(readyMap, SPOT_SOURCE, spotFeatures(habitatSpots));
  }, [readyMap, habitatSpots]);

  useEffect(() => {
    if (readyMap) return handleSpotTaps(readyMap, setPickedSpotId);
  }, [readyMap]);

  const pickedLng = pickedSpot?.lng;
  const pickedLat = pickedSpot?.lat;
  useEffect(() => {
    if (!readyMap || pickedLng === undefined || pickedLat === undefined) return;
    // The map's own taps pick or clear the spot, so a tap on another spot never races the popup's close.
    const popup = new maplibregl.Popup({ closeOnClick: false, maxWidth: POPUP_MAX_WIDTH })
      .setLngLat([pickedLng, pickedLat])
      .setDOMContent(spotPopupNode)
      .addTo(readyMap);
    const clearPick = (): void => setPickedSpotId(null);
    popup.on('close', clearPick);
    return () => {
      popup.off('close', clearPick);
      popup.remove();
    };
  }, [readyMap, pickedSpotId, pickedLng, pickedLat, spotPopupNode]);

  useEffect(() => {
    if (!locationControl || isLocationShown) return;
    return holdCamera(locationControl);
  }, [locationControl, isLocationShown]);

  return (
    <>
      {line?.tone === 'error' && (
        <LocationMessage problem={line.problem} className="scout-location scout-location-error" />
      )}
      {line && line.tone !== 'error' && (
        <p className={`scout-location scout-location-${line.tone}`} role="status">
          {line.tone === 'inside' && <PinIcon />}
          {line.text}
        </p>
      )}
      <MapFrame layout={layout} onLayoutChange={onLayoutChange} look={mapLook}>
        <div className="scout-map" data-location={isLocationShown ? 'shown' : 'hidden'}>
          <BirdingMap
            addLayers={addScoutLayers}
            onReady={setReady}
            data={data}
            inatSightings={inatSightings}
            origin={live.position}
            distanceUnit={distanceUnit}
          />
        </div>
      </MapFrame>
      {pickedSpot &&
        createPortal(
          <SpotPopup spot={pickedSpot} origin={live.position} distanceUnit={distanceUnit} onOpenRow={onOpenSpotRow} />,
          spotPopupNode
        )}
      <SessionPanel
        isEffortTrackingOn={isEffortTrackingOn}
        session={count.session}
        stretches={stretches}
        isScreenLockable={count.isScreenLockable}
        isLocationOff={ready !== null && !live.isTracking && live.error === null}
        onStart={() => count.start(sessionArea, settled !== null && !isInsideStatus(settled))}
        onSaveTyped={(effort) => count.saveTyped(effort, sessionArea)}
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
        effortShare={effortShareFor(count.session ?? { circleCode: null, areaCode: null }, savedAreas)}
        layout={layout}
        lists={lists}
      />
      {prompt && (
        <AreaPauseAlert prompt={prompt} onKeepPaused={dismissPrompt} onResume={count.resume} onStop={stopFromAlert} />
      )}
    </>
  );
}

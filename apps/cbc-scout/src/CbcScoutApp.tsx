import { useMemo, useState } from 'react';
import type { GeolocateControl } from 'maplibre-gl';
import { About } from '@birdspotter/birding-core/About.tsx';
import { BirdingBar, BirdingScreen } from '@birdspotter/birding-core/BirdingBar.tsx';
import { DismissibleMessage } from '@birdspotter/birding-core/DismissibleMessage.tsx';
import { localeDistanceUnit } from '@birdspotter/birding-core/distanceUnit.ts';
import { EbirdKeyForm } from '@birdspotter/birding-core/EbirdKeyForm.tsx';
import { Help } from '@birdspotter/birding-core/Help.tsx';
import { InstallBanner } from '@birdspotter/birding-core/InstallBanner.tsx';
import { messageAfterKeySave } from '@birdspotter/birding-core/keySaveMessage.ts';
import { ListsFrame } from '@birdspotter/birding-core/LayoutFrames.tsx';
import type { MapLayout } from '@birdspotter/birding-core/mapLayout.ts';
import type { InstallPromptStore } from '@birdspotter/birding-core/installPrompt.ts';
import { InatPanel } from '@birdspotter/birding-core/InatSightings.tsx';
import type { InatSighting } from '@birdspotter/birding-core/inaturalist.ts';
import { NearbyPanel } from '@birdspotter/birding-core/NearbyPanel.tsx';
import type { GroupTitles } from '@birdspotter/birding-core/RowGroups.tsx';
import type { AppScreen, Screen } from '@birdspotter/birding-core/screens.ts';
import { writeSettings } from '@birdspotter/birding-core/settings.ts';
import { SettingsForm } from '@birdspotter/birding-core/SettingsForm.tsx';
import type { KeyValueStorage } from '@birdspotter/birding-core/storage.ts';
import { SuggestionsPanel } from '@birdspotter/birding-core/SuggestionsPanel.tsx';
import { tabMarkerStyle } from '@birdspotter/birding-core/tabMarker.ts';
import { useEbirdKey } from '@birdspotter/birding-core/useEbirdKey.ts';
import { useLiveLocation } from '@birdspotter/birding-core/useLiveLocation.ts';
import { useInatSightings } from '@birdspotter/birding-core/useInatSightings.ts';
import { useNearbyData } from '@birdspotter/birding-core/useNearbyData.ts';
import { CBC_CIRCLE_RADIUS_MILES } from '@birdspotter/cbc-manager/services/cbcCircle.ts';
import { AreaDetails, AreaPanel } from './AreaPanel.tsx';
import { areaCloserLook, countCircle, countCircleQuery, inAreaOnly, isInAreaTest } from './areaRegion.ts';
import type { AreaStartup } from './areaStartup.ts';
import { CIRCLE_EBIRD_BACK_DAYS } from './circleEbird.ts';
import { EdgeCueSetting } from './EdgeCueSetting.tsx';
import { EffortIntro } from './EffortIntro.tsx';
import { EffortTrackingSetting } from './EffortTrackingSetting.tsx';
import { MapShowSettings } from './MapShowSettings.tsx';
import { HabitatsPanel, type SpotRowRequest } from './HabitatsPanel.tsx';
import { isMicrohabitatCircle, spotsShownFor, type MicrohabitatSpot } from './microhabitats.ts';
import { activeSavedArea, entryCircleCenter, entryCircleCode } from './savedAreas.ts';
import { BIRDSPOTTER_SIBLING, CBC_SCOUT, CBC_SCOUT_CREDITS } from './scoutIdentity.ts';
import { readScoutSettings, type ScoutSettings } from './scoutSettings.ts';
import { ScoutHelp } from './ScoutHelp.tsx';
import { ScoutMap } from './ScoutMap.tsx';
import { ScoutMark } from './ScoutMark.tsx';
import { useCircleEbird } from './useCircleEbird.ts';
import { useLocalDate } from './useLocalDate.ts';
import { useMicrohabitats } from './useMicrohabitats.ts';
import { useOfflineMap } from './useOfflineMap.ts';
import { useSavedAreas } from './useSavedAreas.ts';

type Panel = 'sightings' | 'hotspots' | 'habitats' | 'notes';

const NO_SPOTS: readonly MicrohabitatSpot[] = [];
const NO_INAT_SIGHTINGS: readonly InatSighting[] = [];

/** @returns the tabs in their order: Habitats only on a habitat spots circle, Notes only with an area */
function shownPanels(isHabitatsShown: boolean, hasArea: boolean): readonly Panel[] {
  const panels: readonly (Panel | null)[] = [
    'sightings',
    'hotspots',
    isHabitatsShown ? 'habitats' : null,
    hasArea ? 'notes' : null,
  ];
  return panels.filter((panel) => panel !== null);
}

type ScoutScreen = Screen | 'areas';

const SCOUT_SCREENS: readonly AppScreen<'areas'>[] = [{ id: 'areas', title: 'Your areas' }];

const CIRCLE_SEARCH_SENDS =
  "Find circle downloads Audubon's list of count circles from the CBC data server, once a year at most; searching it and Circles near me run on the phone. Showing a found circle sends its code to the same server to read its leaders, which are never kept. With no eBird key, an area's circle code goes to the same server for the circle's eBird lists. Share effort opens the compiler's web form or site, with the count's effort in its address, only when the area link names one and the counter taps it.";

const HABITAT_SPOTS_SENDS =
  "On a Bloomington, Minnesota (MNBL) circle or area, CBC Scout asks bloomingtoncbc.org for the count's habitat spots each time it opens, and when you switch to it from another circle or set the spots to Show, unless they are hidden in Settings. Nothing about you or your area goes with it. The phone keeps the last good copy.";

const AREA_COOKIE_SENDS =
  "On iPhone and iPad, CBC Scout in a browser tab keeps the active area in a cookie for up to 7 days, so the area can come along when you add CBC Scout to the Home Screen. It holds any leader's name, phone, or email in the area link. The phone sends it to GitHub with each request for CBC Scout's files. The installed app deletes its copy once it has saved the area.";

const NO_SIGNAL_DAY_NOTE =
  'CBC Scout keeps data it loaded today past 6 hours, until a signal returns or the day ends, so a count out of signal keeps its lists all day.';

const AFTER_INSTALL =
  'Your active area should be in it. If it is not, load it there with Paste link or Scan QR code. Enter your eBird key and settings again.';

// The privacy page sits at the site root, two folders above cbc/scout/.
const PRIVACY_URL = `${import.meta.env.BASE_URL}../../privacy/`;

interface CbcScoutAppProps {
  readonly installPrompt: InstallPromptStore;
  readonly areaStartup: AreaStartup;
  readonly storage: KeyValueStorage | null;
}

const ROUTE_GROUP_TITLES: GroupTitles = { inRegion: 'In the circle', elsewhere: 'Outside the circle' };

interface MessagesProps {
  readonly error: string | null;
  readonly notice: string | null;
  readonly onDismissNotice: () => void;
}

function Messages({ error, notice, onDismissNotice }: MessagesProps) {
  return (
    <>
      {error && (
        <p className="scout-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <DismissibleMessage className="scout-notice" onDismiss={onDismissNotice}>
          {notice}
        </DismissibleMessage>
      )}
    </>
  );
}

function EbirdKeyNeeded({ onAddKey }: { readonly onAddKey: () => void }) {
  return (
    <section className="birding-panel" aria-label="eBird key needed">
      <p>
        Sightings and hotspots come from eBird and need your own free eBird key. Your area, the map, notes, and the
        count work without one.
      </p>
      <button type="button" className="birding-button-primary" onClick={onAddKey}>
        Add eBird key
      </button>
    </section>
  );
}

export function CbcScoutApp({ installPrompt, areaStartup, storage }: CbcScoutAppProps) {
  const [error, setError] = useState<string | null>(areaStartup.error);
  const [notice, setNotice] = useState<string | null>(areaStartup.notice);
  const { ebirdApiKey, saveEbirdKey } = useEbirdKey(setError);
  // With no area yet, the counter's first job is loading one.
  const [screen, setScreen] = useState<ScoutScreen | null>(() => (activeSavedArea(areaStartup.saved) ? null : 'areas'));
  const { areas, activeArea, loadAreaText, pickArea, saveCircle, removeArea } = useSavedAreas({
    startup: areaStartup,
    storage,
    setError,
    setNotice,
    onLoad: () => setScreen(null),
  });
  const offlineMap = useOfflineMap(activeArea?.kind === 'area' ? activeArea : null);
  const [locationControl, setLocationControl] = useState<GeolocateControl | null>(null);
  const live = useLiveLocation(locationControl, storage, CBC_SCOUT);
  const [chosenPanel, setChosenPanel] = useState<Panel>('sightings');
  const [layout, setLayout] = useState<MapLayout>('split');
  const [spotRowRequest, setSpotRowRequest] = useState<SpotRowRequest | null>(null);
  const area = activeArea?.kind === 'area' ? activeArea.data : null;
  const circleCenter = activeArea ? entryCircleCenter(activeArea) : null;
  const [settings, setSettings] = useState(() =>
    readScoutSettings(storage, CBC_SCOUT.settingsStorageKey, localeDistanceUnit(navigator.language))
  );
  const isHabitatCircle = activeArea !== null && isMicrohabitatCircle(entryCircleCode(activeArea));
  const isHabitatsShown = settings.isHabitatSpotsShown && isHabitatCircle;
  const habitatSpots = useMicrohabitats(isHabitatsShown);
  const shownSpots = useMemo(
    () => (habitatSpots && activeArea ? spotsShownFor(habitatSpots, activeArea) : NO_SPOTS),
    [habitatSpots, activeArea]
  );
  const panels = shownPanels(isHabitatsShown, area !== null);
  // A tab that is gone, such as Notes with no area or Habitats on another circle, leaves Sightings showing.
  const panel = panels.includes(chosenPanel) ? chosenPanel : 'sightings';
  const [isSettingsSaved, setIsSettingsSaved] = useState(true);
  const circleQuery = useMemo(() => (circleCenter ? countCircleQuery(circleCenter) : null), [circleCenter]);
  const isInArea = useMemo(() => (area ? isInAreaTest(area, countCircle(area.circleCenter)) : null), [area]);
  const closerLook = useMemo(() => (area && isInArea ? areaCloserLook(area, isInArea) : null), [area, isInArea]);
  // With no signal, data loaded today stays until the signal returns or the day ends.
  const today = useLocalDate();
  // Above the tabs, so Sightings and Hotspots share one load. With nothing active, the search is the size of a count circle.
  const nearby = useNearbyData(
    ebirdApiKey,
    circleQuery,
    live.position,
    CBC_CIRCLE_RADIUS_MILES,
    settings.backDays,
    settings.refreshMinutes * 60 * 1000,
    closerLook,
    today
  );
  // Only an area link reads the circle's eBird lists, and only while there is no key.
  const circleEbird = useCircleEbird(!ebirdApiKey && area ? area.circleCode : null, today);
  const ebirdData = ebirdApiKey ? nearby : circleEbird;
  const shownData = ebirdData ?? nearby;
  const isShowingCircleEbird = !ebirdApiKey && circleEbird !== null;
  const backDays = isShowingCircleEbird ? CIRCLE_EBIRD_BACK_DAYS : settings.backDays;
  const refreshMinutes = isShowingCircleEbird ? null : settings.refreshMinutes;
  // A route has no inside, so its places are grouped against the circle instead of kept to the area.
  const isRoute = area?.outline.type === 'LineString';
  const areaShapeTest = isRoute ? null : isInArea;
  const { regular, notable, hotspots, fetchSpeciesPlaces } = shownData;
  // Keyed on the lists, not on the data object, which is new on every location fix, so the map regroups only when they change.
  const areaLists = useMemo(
    () => (areaShapeTest ? inAreaOnly({ regular, notable, hotspots, fetchSpeciesPlaces }, areaShapeTest) : null),
    [regular, notable, hotspots, fetchSpeciesPlaces, areaShapeTest]
  );
  const areaData = areaLists ? { ...shownData, ...areaLists } : shownData;
  // iNaturalist needs no key, so it follows the search the eBird lists would use, kept to the area as they are.
  const inat = useInatSightings(
    settings.isInatShown,
    circleQuery,
    live.position,
    CBC_CIRCLE_RADIUS_MILES,
    backDays,
    settings.refreshMinutes * 60 * 1000,
    areaShapeTest,
    today
  );
  const groupTitles = isRoute ? ROUTE_GROUP_TITLES : null;

  function changeSettings(next: ScoutSettings): void {
    setSettings(next);
    setIsSettingsSaved(writeSettings(storage, CBC_SCOUT.settingsStorageKey, next));
  }

  function changeKey(key: string, isChecked: boolean): void {
    setNotice((shown) => messageAfterKeySave(shown, isChecked));
    saveEbirdKey(key);
    setScreen(null);
  }

  function setPanel(next: Panel): void {
    setChosenPanel(next);
    setSpotRowRequest(null);
  }

  function openSpotRow(spotId: string): void {
    setChosenPanel('habitats');
    setSpotRowRequest({ spotId });
    if (layout === 'map') setLayout('split');
  }

  function pickActiveArea(key: string): void {
    pickArea(key);
    setScreen(null);
  }

  const lists = (
    <ListsFrame
      layout={layout}
      onLayoutChange={setLayout}
      tabs={
        <div className="birding-tabs" style={tabMarkerStyle(panels.indexOf(panel), panels.length)}>
          <button type="button" aria-pressed={panel === 'sightings'} onClick={() => setPanel('sightings')}>
            Sightings
          </button>
          <button type="button" aria-pressed={panel === 'hotspots'} onClick={() => setPanel('hotspots')}>
            Hotspots
          </button>
          {isHabitatsShown && (
            <button type="button" aria-pressed={panel === 'habitats'} onClick={() => setPanel('habitats')}>
              Habitats
            </button>
          )}
          {area && (
            <button type="button" aria-pressed={panel === 'notes'} onClick={() => setPanel('notes')}>
              Notes
            </button>
          )}
        </div>
      }
    >
      {(panel === 'sightings' || panel === 'hotspots') && !ebirdData && (
        <EbirdKeyNeeded onAddKey={() => setScreen('ebird-key')} />
      )}
      {panel === 'sightings' && !ebirdData && inat && (
        <InatPanel
          inat={inat}
          isInRegion={isInArea}
          groupTitles={groupTitles}
          origin={live.position}
          distanceUnit={settings.distanceUnit}
        />
      )}
      {panel === 'sightings' && ebirdData && (
        <NearbyPanel
          isInRegion={isInArea}
          groupTitles={groupTitles}
          data={areaData}
          inat={inat}
          live={live}
          origin={live.position}
          distanceUnit={settings.distanceUnit}
          backDays={backDays}
          onBackDaysChange={(days) => changeSettings({ ...settings, backDays: days })}
          refreshMinutes={refreshMinutes}
          onFixKey={() => setScreen('ebird-key')}
        />
      )}
      {panel === 'hotspots' && ebirdData && (
        <SuggestionsPanel
          isInRegion={isInArea}
          data={areaData}
          live={live}
          origin={live.position}
          distanceUnit={settings.distanceUnit}
          backDays={backDays}
          refreshMinutes={refreshMinutes}
          onFixKey={() => setScreen('ebird-key')}
        />
      )}
      {panel === 'habitats' && (
        <HabitatsPanel
          set={habitatSpots}
          spots={shownSpots}
          origin={live.position}
          distanceUnit={settings.distanceUnit}
          request={spotRowRequest}
        />
      )}
      {panel === 'notes' && area && (
        <section className="birding-panel scout-notes" aria-label="Notes">
          <AreaDetails area={area} />
          {!area.note && <p>No note from your compiler for this area.</p>}
        </section>
      )}
    </ListsFrame>
  );

  return (
    <div className="scout">
      <BirdingBar title={CBC_SCOUT.name} mark={<ScoutMark />} appScreens={SCOUT_SCREENS} onOpen={setScreen} />
      <InstallBanner appName={CBC_SCOUT.name} afterInstall={AFTER_INSTALL} installPrompt={installPrompt} />
      {/* The Your areas screen covers these, so it shows them itself. */}
      {screen !== 'areas' && <Messages error={error} notice={notice} onDismissNotice={() => setNotice(null)} />}
      <ScoutMap
        active={activeArea}
        savedAreas={areas}
        live={live}
        data={areaData}
        inatSightings={inat?.sightings ?? NO_INAT_SIGHTINGS}
        onLocationControl={setLocationControl}
        storage={storage}
        isEdgeCueOn={settings.isEdgeCueOn}
        isEffortTrackingOn={settings.isEffortTrackingOn}
        isRouteShown={settings.isEffortTrackingOn && settings.isRouteShown}
        habitatSpots={shownSpots}
        onOpenSpotRow={openSpotRow}
        isLocationShown={settings.isLocationShown}
        setError={setError}
        setNotice={setNotice}
        distanceUnit={settings.distanceUnit}
        mapLook={settings.mapLook}
        layout={layout}
        onLayoutChange={setLayout}
        lists={lists}
      />
      {!screen && settings.isEffortTrackingOn && !settings.isEffortIntroSeen && (
        <EffortIntro
          onKeep={() => changeSettings({ ...settings, isEffortIntroSeen: true })}
          onTurnOff={() => changeSettings({ ...settings, isEffortIntroSeen: true, isEffortTrackingOn: false })}
        />
      )}
      {screen && (
        <BirdingScreen
          screen={screen}
          appScreens={SCOUT_SCREENS}
          closeText="Back to map"
          onClose={() => setScreen(null)}
        >
          {screen === 'areas' && (
            <>
              <Messages error={error} notice={notice} onDismissNotice={() => setNotice(null)} />
              <AreaPanel
                areas={areas}
                activeArea={activeArea}
                offlineMap={offlineMap}
                position={live.position}
                isTracking={live.isTracking}
                onLoadText={loadAreaText}
                onSaveCircle={saveCircle}
                onPick={pickActiveArea}
                onRemove={removeArea}
              />
            </>
          )}
          {screen === 'ebird-key' && (
            <EbirdKeyForm appName={CBC_SCOUT.name} device="phone" savedKey={ebirdApiKey} onSave={changeKey} />
          )}
          {screen === 'settings' && (
            <SettingsForm
              appName={CBC_SCOUT.name}
              settings={settings}
              isSaved={isSettingsSaved}
              isRadiusShown={false}
              onChange={(next) => changeSettings({ ...settings, ...next })}
            >
              <EdgeCueSetting
                isOn={settings.isEdgeCueOn}
                onChange={(isEdgeCueOn) => changeSettings({ ...settings, isEdgeCueOn })}
              />
              <EffortTrackingSetting
                isOn={settings.isEffortTrackingOn}
                onChange={(isEffortTrackingOn) => changeSettings({ ...settings, isEffortTrackingOn })}
              />
              <MapShowSettings
                isRouteShown={settings.isRouteShown}
                isLocationShown={settings.isLocationShown}
                isHabitatSpotsShown={settings.isHabitatSpotsShown}
                onChange={(shown) => changeSettings({ ...settings, ...shown })}
              />
            </SettingsForm>
          )}
          {screen === 'help' && (
            <Help
              appName={CBC_SCOUT.name}
              privacyUrl={PRIVACY_URL}
              distanceUnit={settings.distanceUnit}
              appSends={`${CIRCLE_SEARCH_SENDS} ${HABITAT_SPOTS_SENDS} ${AREA_COOKIE_SENDS}`}
              noSignalNote={NO_SIGNAL_DAY_NOTE}
              afterInstall={AFTER_INSTALL}
            >
              <ScoutHelp distanceUnit={settings.distanceUnit} />
            </Help>
          )}
          {screen === 'about' && <About siblingApp={BIRDSPOTTER_SIBLING} credits={CBC_SCOUT_CREDITS} />}
        </BirdingScreen>
      )}
    </div>
  );
}

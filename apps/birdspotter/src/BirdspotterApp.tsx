import { useCallback, useEffect, useRef, useState } from 'react';
import type { GeolocateControl, Map as MapLibreMap } from 'maplibre-gl';
import { About } from '@birdspotter/birding-core/About.tsx';
import { BirdingBar, BirdingScreen } from '@birdspotter/birding-core/BirdingBar.tsx';
import { BirdingMap, type ReadyMap } from '@birdspotter/birding-core/BirdingMap.tsx';
import { localeDistanceUnit } from '@birdspotter/birding-core/distanceUnit.ts';
import { ebirdKeyRequestUrl } from '@birdspotter/birding-core/ebird.ts';
import { EbirdKeyForm } from '@birdspotter/birding-core/EbirdKeyForm.tsx';
import { EbirdKeyNeeded, EbirdKeyNeededPanel } from '@birdspotter/birding-core/EbirdKeyNeeded.tsx';
import { Help } from '@birdspotter/birding-core/Help.tsx';
import { PinIcon } from '@birdspotter/birding-core/icons.tsx';
import type { InatSighting } from '@birdspotter/birding-core/inaturalist.ts';
import { InstallBanner } from '@birdspotter/birding-core/InstallBanner.tsx';
import { messageAfterKeySave } from '@birdspotter/birding-core/keySaveMessage.ts';
import { ListsFrame, MapFrame } from '@birdspotter/birding-core/LayoutFrames.tsx';
import { LocationMessage } from '@birdspotter/birding-core/LocationMessage.tsx';
import type { InstallPromptStore } from '@birdspotter/birding-core/installPrompt.ts';
import type { MapLayout } from '@birdspotter/birding-core/mapLayout.ts';
import type { LngLat } from '@birdspotter/birding-core/nearby.ts';
import { NearbyPanel } from '@birdspotter/birding-core/NearbyPanel.tsx';
import type { FoundPlace } from '@birdspotter/birding-core/placeSearch.ts';
import type { Screen } from '@birdspotter/birding-core/screens.ts';
import {
  isRadiusBelowWidest,
  readSettings,
  searchRadiusMiles,
  writeSettings,
  type BirdingSettings,
} from '@birdspotter/birding-core/settings.ts';
import { SettingsForm } from '@birdspotter/birding-core/SettingsForm.tsx';
import type { KeyValueStorage } from '@birdspotter/birding-core/storage.ts';
import { SuggestionsPanel } from '@birdspotter/birding-core/SuggestionsPanel.tsx';
import { tabMarkerStyle } from '@birdspotter/birding-core/tabMarker.ts';
import { useEbirdKey } from '@birdspotter/birding-core/useEbirdKey.ts';
import { followPersonAgain, startTracking, stopFollowingPerson } from '@birdspotter/birding-core/locationTracking.ts';
import { useLiveLocation } from '@birdspotter/birding-core/useLiveLocation.ts';
import { useInatSightings } from '@birdspotter/birding-core/useInatSightings.ts';
import { useNearbyData } from '@birdspotter/birding-core/useNearbyData.ts';
import { BIRDSPOTTER, BIRDSPOTTER_CREDITS, CBC_SCOUT_SIBLING } from './appIdentity.ts';
import { BirdspotterHelp } from './BirdspotterHelp.tsx';
import { BirdspotterMark } from './BirdspotterMark.tsx';
import { isFirstRunDone, markFirstRunDone } from './firstRun.ts';
import { FirstRunScreen } from './FirstRunScreen.tsx';
import { HOTSPOTS_KEY_TEXT, sightingsKeyPrompt } from './keyPrompt.ts';
import { waitForFirstFix } from './nearMe.ts';
import { PlaceSearch } from './PlaceSearch.tsx';
import { placeBounds, placeLngLat } from './placeSearch.ts';
import { useChosenPlaceMarker } from './useChosenPlaceMarker.ts';
import { useSearchHere } from './useSearchHere.ts';

type Panel = 'sightings' | 'hotspots';

const PANELS: readonly Panel[] = ['sightings', 'hotspots'];

const NO_INAT_SIGHTINGS: readonly InatSighting[] = [];

const AFTER_INSTALL = 'Enter your eBird key, if you use one, and your settings again.';

const PLACE_SEARCH_SENDS = "A place name you search for goes to OpenStreetMap's place search, Nominatim.";

// The privacy page sits at the site root, one folder above app/.
const PRIVACY_URL = `${import.meta.env.BASE_URL}../privacy/`;

interface BirdspotterAppProps {
  readonly installPrompt: InstallPromptStore;
  readonly storage: KeyValueStorage | null;
}

export function BirdspotterApp({ installPrompt, storage }: BirdspotterAppProps) {
  const [error, setError] = useState<string | null>(null);
  const { ebirdApiKey, saveEbirdKey } = useEbirdKey(setError);
  // A key saved before the first screen existed means the person has been through it.
  const [isFirstRunShown, setIsFirstRunShown] = useState(() => !ebirdApiKey && !isFirstRunDone(storage));
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const [locationControl, setLocationControl] = useState<GeolocateControl | null>(null);
  const live = useLiveLocation(locationControl, storage, BIRDSPOTTER);
  const [chosenPlace, setChosenPlace] = useState<LngLat | null>(null);
  const [isFindingPerson, setIsFindingPerson] = useState(false);
  const origin = chosenPlace ?? live.position;
  const [panel, setPanel] = useState<Panel>('sightings');
  const [layout, setLayout] = useState<MapLayout>('split');
  const [screen, setScreen] = useState<Screen | null>(null);
  const [settings, setSettings] = useState(() =>
    readSettings(storage, BIRDSPOTTER.settingsStorageKey, localeDistanceUnit(navigator.language))
  );
  const [isSettingsSaved, setIsSettingsSaved] = useState(true);
  const pinnedQuery = chosenPlace ? { center: chosenPlace, radiusMiles: searchRadiusMiles(settings) } : null;
  const refreshMs = settings.refreshMinutes * 60 * 1000;
  // Above both tabs, so Sightings and Hotspots share one load.
  const nearby = useNearbyData(
    ebirdApiKey,
    pinnedQuery,
    live.position,
    searchRadiusMiles(settings),
    settings.backDays,
    refreshMs,
    null,
    null
  );
  const inat = useInatSightings(
    settings.isInatShown,
    pinnedQuery,
    live.position,
    searchRadiusMiles(settings),
    settings.backDays,
    refreshMs,
    null,
    null
  );
  const takeMap = useCallback((ready: ReadyMap | null) => {
    setMap(ready?.map ?? null);
    setLocationControl(ready?.locationControl ?? null);
  }, []);
  useChosenPlaceMarker(map, chosenPlace);
  const searchHere = useSearchHere(map, origin);
  // The pill leaves once the place is marked, so focus moves to Near me rather than drop to the page.
  const isNearMeFocusDue = useRef(false);

  useEffect(() => {
    if (!isFindingPerson || !locationControl) return;
    return waitForFirstFix(locationControl, (outcome) => {
      setIsFindingPerson(false);
      if (outcome === 'failed') return;
      setChosenPlace(null);
      followPersonAgain(locationControl);
    });
  }, [isFindingPerson, locationControl]);

  function searchAtMapCenter(): void {
    if (!map) return;
    const { lng, lat } = map.getCenter();
    setIsFindingPerson(false);
    setChosenPlace([lng, lat]);
    isNearMeFocusDue.current = true;
    if (locationControl) stopFollowingPerson(locationControl);
  }

  function goToFoundPlace(place: FoundPlace): void {
    if (!map) return;
    const center = placeLngLat(place);
    setIsFindingPerson(false);
    setChosenPlace(center);
    isNearMeFocusDue.current = true;
    if (locationControl) stopFollowingPerson(locationControl);
    const bounds = placeBounds(center, searchRadiusMiles(settings));
    if (bounds) map.fitBounds(bounds, { animate: false });
    else map.jumpTo({ center: { lng: place.lng, lat: place.lat } });
  }

  function focusNearMeIfDue(button: HTMLButtonElement | null): void {
    if (!button || !isNearMeFocusDue.current) return;
    isNearMeFocusDue.current = false;
    button.focus();
  }

  function lookNearPerson(): void {
    // The place and its rows stay until the person is found, so the lists never go empty while location starts.
    if (locationControl && !live.position) {
      startTracking(locationControl);
      setIsFindingPerson(true);
      return;
    }
    setChosenPlace(null);
    if (locationControl) followPersonAgain(locationControl);
  }

  function changeSettings(next: BirdingSettings): void {
    setSettings(next);
    setIsSettingsSaved(writeSettings(storage, BIRDSPOTTER.settingsStorageKey, next));
  }

  const emptyActions = (
    <>
      {isRadiusBelowWidest(settings) && (
        <button type="button" onClick={() => setScreen('settings')}>
          Change search radius
        </button>
      )}
      <p>Or search for a place, or move the map and tap Search here.</p>
    </>
  );

  function changeKey(key: string, isChecked: boolean): void {
    // Set first, so a storage error from saving the key replaces it.
    setError((shown) => messageAfterKeySave(shown, isChecked));
    saveEbirdKey(key);
    setScreen(null);
  }

  function finishFirstRun(): void {
    markFirstRunDone(storage);
    setIsFirstRunShown(false);
  }

  function saveFirstKey(key: string, isChecked: boolean): void {
    changeKey(key, isChecked);
    finishFirstRun();
  }

  const openKeyScreen = () => setScreen('ebird-key');
  const getKeyLink = (
    <a href={ebirdKeyRequestUrl(BIRDSPOTTER.name)} target="_blank" rel="noreferrer">
      Get a free key
    </a>
  );
  const keyPrompt = sightingsKeyPrompt(ebirdApiKey !== '', settings.isInatShown);
  const sightingsKeyNeeded = keyPrompt && (
    <EbirdKeyNeeded text={keyPrompt.text} onAddKey={openKeyScreen}>
      {getKeyLink}
      {keyPrompt.isInatOffered && (
        <button type="button" onClick={() => changeSettings({ ...settings, isInatShown: true })}>
          Show iNaturalist sightings
        </button>
      )}
    </EbirdKeyNeeded>
  );

  return (
    <div className="birdspotter">
      {!isFirstRunShown && <BirdingBar title={BIRDSPOTTER.name} mark={<BirdspotterMark />} onOpen={setScreen} />}
      <InstallBanner appName={BIRDSPOTTER.name} afterInstall={AFTER_INSTALL} installPrompt={installPrompt} />
      {error && (
        <p className="birdspotter-error" role="alert">
          {error}
        </p>
      )}
      {isFirstRunShown ? (
        <FirstRunScreen
          isInatShown={settings.isInatShown}
          onInatShownChange={(isInatShown) => changeSettings({ ...settings, isInatShown })}
          onSaveKey={saveFirstKey}
          onContinue={finishFirstRun}
          onHelp={() => setScreen('help')}
        />
      ) : (
        <>
          {live.error && <LocationMessage problem={live.error} className="birdspotter-error" />}
          {layout !== 'list' && <PlaceSearch isReady={map !== null} onPick={goToFoundPlace} />}
          <MapFrame layout={layout} onLayoutChange={setLayout} look={settings.mapLook}>
            <BirdingMap
              onReady={takeMap}
              data={nearby}
              inatSightings={inat?.sightings ?? NO_INAT_SIGHTINGS}
              origin={origin}
              distanceUnit={settings.distanceUnit}
            />
            <div className="birdspotter-map-overlay">
              {searchHere.isMoving && <div className="birdspotter-crosshair birding-on-map" aria-hidden="true" />}
              {chosenPlace && (
                <div className="birdspotter-place-chip birding-on-map" role="status">
                  <span>Around the pin</span>
                  <button type="button" ref={focusNearMeIfDue} onClick={lookNearPerson}>
                    {isFindingPerson ? 'Finding you…' : 'Near me'}
                  </button>
                </div>
              )}
              {searchHere.isPillShown && (
                <button type="button" className="birdspotter-search-here birding-on-map" onClick={searchAtMapCenter}>
                  <PinIcon />
                  Search here
                </button>
              )}
            </div>
          </MapFrame>
          <ListsFrame
            layout={layout}
            onLayoutChange={setLayout}
            tabs={
              <div className="birding-tabs" style={tabMarkerStyle(PANELS.indexOf(panel), PANELS.length)}>
                <button type="button" aria-pressed={panel === 'sightings'} onClick={() => setPanel('sightings')}>
                  Sightings
                </button>
                <button type="button" aria-pressed={panel === 'hotspots'} onClick={() => setPanel('hotspots')}>
                  Hotspots
                </button>
              </div>
            }
          >
            {panel === 'sightings' && keyPrompt?.isInatOffered && (
              <section className="birding-panel" aria-label="Sightings">
                {sightingsKeyNeeded}
              </section>
            )}
            {panel === 'sightings' && !keyPrompt?.isInatOffered && (
              <NearbyPanel
                isInRegion={null}
                groupTitles={null}
                data={nearby}
                inat={inat}
                live={live}
                origin={origin}
                distanceUnit={settings.distanceUnit}
                backDays={settings.backDays}
                onBackDaysChange={(backDays) => changeSettings({ ...settings, backDays })}
                refreshMinutes={settings.refreshMinutes}
                onFixKey={openKeyScreen}
                emptyActions={emptyActions}
                keyNeeded={sightingsKeyNeeded}
              />
            )}
            {panel === 'hotspots' && !ebirdApiKey && (
              <EbirdKeyNeededPanel text={HOTSPOTS_KEY_TEXT} onAddKey={openKeyScreen}>
                {getKeyLink}
              </EbirdKeyNeededPanel>
            )}
            {panel === 'hotspots' && ebirdApiKey && (
              <SuggestionsPanel
                isInRegion={null}
                data={nearby}
                live={live}
                origin={origin}
                distanceUnit={settings.distanceUnit}
                backDays={settings.backDays}
                refreshMinutes={settings.refreshMinutes}
                onFixKey={openKeyScreen}
                emptyActions={emptyActions}
              />
            )}
          </ListsFrame>
        </>
      )}
      {screen && (
        <BirdingScreen
          screen={screen}
          closeText={isFirstRunShown ? 'Back' : 'Back to map'}
          onClose={() => setScreen(null)}
        >
          {screen === 'ebird-key' && (
            <EbirdKeyForm appName={BIRDSPOTTER.name} device="phone" savedKey={ebirdApiKey} onSave={changeKey} />
          )}
          {screen === 'settings' && (
            <SettingsForm
              appName={BIRDSPOTTER.name}
              settings={settings}
              isSaved={isSettingsSaved}
              isRadiusShown
              onChange={changeSettings}
            />
          )}
          {screen === 'help' && (
            <Help
              appName={BIRDSPOTTER.name}
              privacyUrl={PRIVACY_URL}
              distanceUnit={settings.distanceUnit}
              appSends={PLACE_SEARCH_SENDS}
              afterInstall={AFTER_INSTALL}
            >
              <BirdspotterHelp />
            </Help>
          )}
          {screen === 'about' && <About siblingApp={CBC_SCOUT_SIBLING} credits={BIRDSPOTTER_CREDITS} />}
        </BirdingScreen>
      )}
    </div>
  );
}

import type { ReactNode } from 'react';
import type { DistanceUnit } from './distanceUnit.ts';
import { EBIRD_TERMS_URL, ebirdKeyRequestUrl } from './ebird.ts';
import { AppleInstallStepsList } from './InstallBanner.tsx';
import { allowLocationSteps } from './locationHelp.ts';

export const DISCUSSIONS_URL = 'https://github.com/lizmstanley/birdspotter/discussions';

interface HelpProps {
  readonly appName: string;
  /** The site's privacy page, which sits outside every app's folder. */
  readonly privacyUrl: string;
  readonly distanceUnit: DistanceUnit;
  /** A sentence naming what only this app sends, and to whom, before the shared line on IP addresses. */
  readonly appSends?: string;
  /** A sentence ending the no-signal section, on when this app keeps eBird data longer. */
  readonly noSignalNote?: string;
  /** Sentences on what the installed app holds and what to enter again in it, on iPhone and iPad. */
  readonly afterInstall: string;
  /** The app's own sections, after the shared ones. */
  readonly children?: ReactNode;
}

// Each matches DIRECTION_MIN_MILES in nearby.ts.
const DIRECTION_MIN_TEXT: Readonly<Record<DistanceUnit, string>> = {
  mi: 'a tenth of a mile',
  km: '160 meters',
};

export function Help({ appName, privacyUrl, distanceUnit, appSends, noSignalNote, afterInstall, children }: HelpProps) {
  return (
    <div className="birding-help">
      <h2>What the lists show</h2>
      <p>
        <strong>Sightings</strong> lists notable sightings, then recent sightings, nearest first, or newest first
        when there is no place to measure from, such as with location off.
        Pick how many days back: 1, 3, 7, 14, or 30. {appName} keeps that choice until you change it. Notable sightings
        include reports still waiting for review. One an eBird reviewer has confirmed is marked{' '}
        <strong>Notable, confirmed</strong>. Each sighting says how long ago it was reported and links to its eBird checklist. To
        find one bird, type part of its name in the <strong>Species</strong> field, such as &quot;hawk&quot; or
        &quot;coopers&quot;, and pick it from the suggestions. Case, spaces, and punctuation don&apos;t matter. The
        suggestions hold only species in the lists, and both lists then show only that species. Tap the X in the field
        to see every sighting again. Pick <strong>Sort</strong> to list sightings by name, place, date (newest
        first), or distance (nearest first). Distance is offered only when there is a place to measure from. Tap{' '}
        <strong>Refresh sightings</strong> to ask
        eBird for the latest sightings now instead of waiting for the next check. Hotspots don&apos;t refresh.
      </p>
      <p>
        A sighting shows the species&apos; latest report. Tap its name to open that checklist. Tap the place and time
        under the name to see each place it was reported in those days, nearest first or newest first, with the
        latest report there.
        Tap it again to close the list. For a notable species,
        that is every place with a notable report. For any other species, {appName} asks eBird when you open it, so it
        needs a signal, unless you opened that species in the last 6 hours.
      </p>
      <p>
        <strong>iNaturalist sightings</strong>, after the eBird lists, shows recent research-grade bird observations
        from iNaturalist over the same search and days back, one row per species with its latest observation. It needs
        no eBird key. Each row names the observer&apos;s iNaturalist login and the observation&apos;s license, and its
        species name opens the observation on iNaturalist. Observations with a hidden or rough location, and those
        named only to a genus, are left out. The <strong>Species</strong> field and <strong>Sort</strong> work on it
        too: a species iNaturalist and eBird both list, by scientific name, is one choice. iNaturalist sends at most 200
        observations per search, so in a busy place the list says it covers the latest 200. To hide it, open the
        menu, tap <strong>Settings</strong>, and set <strong>iNaturalist sightings</strong> to Hide.
      </p>
      <p>
        <strong>Hotspots</strong> lists <strong>Hotspots to visit</strong>, ranked by the species reported there.
        Tap a hotspot&apos;s species count to see which species, each linked to its eBird checklist. To narrow the
        list, tap the magnifying glass and type part of a hotspot&apos;s name or a species&apos; name. It then shows
        only the hotspots with that name or with that species in their species list.
      </p>
      <p>
        Once location is on, every place shows its distance from you and its direction once it&apos;s more than{' '}
        {DIRECTION_MIN_TEXT[distanceUnit]} away. Every place has
        a directions button (an arrow). It opens Apple Maps on iPhone and iPad, and Google Maps everywhere else.
      </p>

      <h2>What the map shows</h2>
      <p>
        The map shows a dot for each place in the lists: green for a hotspot, blue for a place
        with sightings, purple for an iNaturalist sighting, and a larger amber dot with a dark ring for a place with a notable sighting. Close places
        join into one larger gray dot until you zoom in. Tap it to zoom in. It is amber when it holds a notable place.
      </p>
      <p>
        Tap a place to see its name, the notable species there, how many other species were reported, its distance
        and direction once location is on, and a directions button (an arrow). Tap a purple dot to see the species,
        where and when it was seen, the observer and license, and a link to the observation. The dots stay with no signal for as
        long as the lists keep their data.
      </p>
      <p>
        The map and the lists share the screen. Tap the down arrow at the bottom of the map to give the map the whole
        screen, and the up arrow there to bring the lists back. Tap the up arrow beside the tabs to give the lists the
        whole screen, and the down arrow there to bring the map back. The map keeps its place and zoom. Each time you
        open {appName}, the map and the lists share the screen again.
      </p>
      <p>
        The map is light unless you change it. Open the menu, tap <strong>Settings</strong>, and pick{' '}
        <strong>Light</strong>, <strong>Dark</strong>, or <strong>Match phone</strong> under{' '}
        <strong>Map look</strong>. Match phone turns the map dark while the phone is set to dark. The rest of{' '}
        {appName} always follows the phone.
      </p>

      <h2>The eBird key</h2>
      <p>
        {appName} uses your own free eBird API key. Request one on the{' '}
        <a href={ebirdKeyRequestUrl(appName)} target="_blank" rel="noreferrer">
          eBird API key request page
        </a>
        . Sign in there, on eBird&apos;s website, even if you are signed in to the eBird app. The form is already
        filled in for you. All you have to do is press <strong>Submit Request</strong>, which accepts eBird&apos;s{' '}
        <a href={EBIRD_TERMS_URL} target="_blank" rel="noreferrer">
          Terms of Use
        </a>
        . If the form is blank after you sign in, open the link again. After you press{' '}
        <strong>Submit Request</strong>, the key shows up right away. Copy it, then tap{' '}
        <strong>Paste key</strong> where {appName} asks for it, or paste it into the box and tap <strong>Save
        key</strong>. {appName} checks the key with eBird before saving it. If eBird can&apos;t answer, such as with
        no signal, it saves the key and says it could not check it yet.
      </p>
      <p>
        To change it later, open the menu and tap <strong>eBird key</strong>. If eBird rejects the key, the lists
        show a <strong>Fix eBird key</strong> button that opens the same screen. Apps from this site share one saved
        key in the same browser. On iPhone and iPad, each home screen app keeps its own, so enter it once in each.
      </p>

      <h2>Location</h2>
      <p>
        Tap the location button on the map to show where you are. Tap it again any
        time to bring the map back to you; a tap never turns location off. Location is on again the next time you open{' '}
        {appName}. To turn location off, block it for {appName} in the phone&apos;s settings. If the phone blocks location,{' '}
        {appName} says so above the map. Tap that line for the steps, or tap the X to put it away.
      </p>
      <p>Steps for this device: {allowLocationSteps(appName, navigator.userAgent, navigator.maxTouchPoints)}</p>

      <h2>No signal</h2>
      <p>
        {appName} opens with no signal once it has opened with a signal since its last update. It needs a signal to
        check eBird and iNaturalist.
        If the signal drops, the lists keep the eBird data they last loaded and say when it was fetched. Once that
        data is 6 hours old, it leaves the screen until a signal returns, so the sightings shown stay
        fresh.{noSignalNote && ` ${noSignalNote}`}
      </p>

      <h2>Install it</h2>
      <p>On iPhone and iPad, in Safari, Chrome, or another browser:</p>
      <AppleInstallStepsList appName={appName} afterInstall={afterInstall} />
      <p>
        On Android, in Chrome, tap <strong>Install</strong> on the bar at the top, once Chrome offers it. {appName}{' '}
        also works in a plain browser tab.
      </p>

      <h2>What stays on the phone</h2>
      <p>
        {appName} has no account, and no server keeps anything about you. The phone keeps the eBird key, your settings and days
        back, whether location is on, {appName}&apos;s own files, and copies of recent eBird and iNaturalist results. {appName} sends
        the key, the places to search, the days back, and any species whose places you open to eBird, the place to
        search and the days back to iNaturalist unless its sightings are hidden, and map views to OpenFreeMap for the
        map. GitHub, which hosts the site, sends {appName}&apos;s files. {appSends && `${appSends} `}
        Each of them sees your phone&apos;s IP address. Nothing goes to any other server. The directions button, checklist links,
        observation links, and eBird&apos;s Terms of Use link open Apple Maps, Google Maps, eBird, iNaturalist, or the
        Cornell Lab only when tapped.
      </p>
      <p>
        <a href={privacyUrl} target="_blank" rel="noreferrer">
          Privacy: what the phone apps send and keep
        </a>
      </p>

      <h2>Data and credits</h2>
      <p>
        To see where {appName}&apos;s data comes from, with links to each source, open the menu and tap{' '}
        <strong>About</strong>.
      </p>

      <h2>Questions and ideas</h2>
      <p>
        If something is confusing, broken, or missing, or you have an idea, tell me on{' '}
        <a href={DISCUSSIONS_URL} target="_blank" rel="noreferrer">
          GitHub Discussions
        </a>
        . <strong>Feedback</strong> in the menu opens it too. Discussions are public, so please don&apos;t post
        anyone&apos;s name, phone number, or email.
      </p>

      {children}
    </div>
  );
}

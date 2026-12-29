import { About, DataCreditsList } from '@birdspotter/birding-core/About.tsx';
import { CBC_DATA_CREDIT } from '@birdspotter/birding-core/audubonCircles.ts';
import {
  EBIRD_CREDIT,
  MAP_CREDIT,
  PLACE_SEARCH_CREDIT,
  type DataCredit,
} from '@birdspotter/birding-core/dataCredits.ts';
import { EBIRD_TERMS_URL } from '@birdspotter/birding-core/ebird.ts';
import { EbirdKeyForm } from '@birdspotter/birding-core/EbirdKeyForm.tsx';
import type { CbcDb } from '../db/cbcDb';
import type { DataStore } from '../services/dataStore';
import { CBC_SCOUT_URL, BIRDSPOTTER_URL } from '../services/shareApp.ts';
import type { ConfirmDialogConfig } from './ConfirmDialog';
import { DataStoreSettings } from './DataStoreSettings';

export const DISCUSSIONS_URL = 'https://github.com/lizmstanley/birdspotter/discussions';
// The privacy page sits at the site root, two folders above cbc/manager/.
const PRIVACY_URL = `${import.meta.env.BASE_URL}../../privacy/`;
// The circle search falls back to the place search when no circle matches.
const MANAGER_CREDITS: readonly DataCredit[] = [EBIRD_CREDIT, CBC_DATA_CREDIT, MAP_CREDIT, PLACE_SEARCH_CREDIT];
const SERVER_COMMAND = 'npx @lizmstanley/cbc-local-db';
const SERVER_DOWNLOADS_URL = 'https://github.com/lizmstanley/birdspotter/releases?q=cbc-local-db&expanded=true';

interface Props {
  /** The saved eBird API key, or empty. */
  ebirdApiKey: string;
  /**
   * Saves the key for every circle; an empty string removes it.
   * @param isChecked false when eBird could not check the key, so it is saved unchecked
   */
  onSaveEbirdKey: (key: string, isChecked: boolean) => void;
  /** Where the data lives on this page load. */
  dataStore: DataStore;
  /** The database opened from `dataStore`. */
  db: CbcDb;
  confirm: (config: ConfirmDialogConfig) => void;
}

export function HelpPage({ ebirdApiKey, onSaveEbirdKey, dataStore, db, confirm }: Props) {
  return (
    <div className="stack">
      <div className="card">
        <h2>Quick Start for Compilers</h2>
        <ol className="help-list">
          <li>
            <strong>Add your circle:</strong> click <strong>+ Add Circle</strong> in the top bar, search by circle code
            or name, and click <strong>Add &amp; Select</strong>. A circle from Audubon&apos;s list brings in the
            sectors its count entered on its Audubon circle page as areas. To add or replace outlines, click{' '}
            <strong>Import KML / KMZ / GeoJSON</strong> on the <strong>Map</strong> tab.
          </li>
          <li>
            <strong>Add notes for counters:</strong> on the <strong>All Areas</strong> tab, click an area, type in{' '}
            <strong>Note for counters</strong>, and click <strong>Save Note</strong>. The note goes in the area&apos;s
            link, so anyone with the link can read it.
          </li>
          <li>
            <strong>Send counters their links:</strong> for one area, click <strong>Share Area</strong> on its page,
            then <strong>Share Link</strong> or <strong>Copy Link</strong>. For every area, use{' '}
            <strong>Area Links for CBC Scout</strong> at the top of the <strong>All Areas</strong> tab:{' '}
            <strong>Copy Links</strong> to paste into an email, or <strong>Download CSV</strong>. Each link opens the
            area in CBC Scout on the counter&apos;s phone.
          </li>
          <li>
            <strong>Show QR codes in person:</strong> in <strong>Area Links for CBC Scout</strong>, click{' '}
            <strong>Show QR codes</strong>. Each area&apos;s name and QR code show large on your screen, one at a time, for counters to scan; use{' '}
            <strong>Previous</strong> and <strong>Next</strong> to move between areas.
          </li>
          <li>
            <strong>Put a map on your website:</strong> on the <strong>Map</strong> tab, under{' '}
            <strong>Share map</strong>, click <strong>Copy HTML</strong> and paste it into an HTML or embed block, or{' '}
            <strong>Download HTML</strong> and upload the file.
          </li>
        </ol>
        <p className="muted">
          Hotspots and eBird sightings on the map need your own free eBird key (section 1). iNaturalist sightings
          load without one: click <strong>Load Hotspots &amp; Sightings</strong> on the <strong>Map</strong> tab.
        </p>
      </div>

      <div className="card">
        <h2>API Keys &amp; Setup Guide</h2>
        <p className="muted">
          CBC Circle Manager runs on your computer with no central server. Only{' '}
          <strong>one free API key</strong> (eBird) is needed to load live hotspots and recent eBird
          sightings. iNaturalist sightings need no key.
        </p>

        <h3>1. eBird API Key (Required for Hotspots &amp; eBird Sightings)</h3>
        {/* A new key remounts the form, so Remove Key also clears the box. */}
        <EbirdKeyForm key={ebirdApiKey} appName="CBC Circle Manager" device="computer" savedKey={ebirdApiKey} onSave={onSaveEbirdKey} />
        <div className="ebird-bar">
          <span className="muted">{ebirdApiKey ? 'A key is saved.' : 'No key saved yet.'}</span>
          {ebirdApiKey && (
            <button type="button" title="Forget the key in this browser" onClick={() => onSaveEbirdKey('', true)}>
              Remove Key
            </button>
          )}
        </div>
        <ul className="help-list">
          <li>One key works for every circle and for scouting.</li>
          <li>
            The sightings are recent eBird and iNaturalist reports, there to help counters know what to look for on count day. They are not count records: only what a count&apos;s own parties find counts.
          </li>
          <li>
            <strong>iNaturalist sightings:</strong> <strong>Load Hotspots &amp; Sightings</strong> on a map also
            asks iNaturalist for research-grade bird observations with an open location inside the circle over the
            same days back, and shows the latest of each species, with its observer and license. It sends{' '}
            <code>api.inaturalist.org</code> the circle&apos;s center, its radius, and the first day to search, with
            no key. The browser keeps those results for up to 6 hours, as it does eBird&apos;s sightings. Observations
            come from{' '}
            <a href="https://www.inaturalist.org" target="_blank" rel="noreferrer">
              iNaturalist
            </a>
            , shared by their observers under the license each one shows. With no eBird key saved, it loads the
            iNaturalist sightings alone and says that a key adds hotspots and eBird sightings.
          </li>
          <li>
            Your key is saved only in your browser&apos;s <code>localStorage</code> and sent
            directly from your browser to <code>api.ebird.org</code>.
          </li>
          <li>
            This web app saves eBird results in this browser: hotspots for the rest of the day and
            sightings for up to 6 hours, so they stay fresh. CBC Scout checks for new sightings
            more often (see section 4). Bird data comes from{' '}
            <a href="https://ebird.org" target="_blank" rel="noreferrer">eBird.org</a> under the{' '}
            <a href={EBIRD_TERMS_URL} target="_blank" rel="noreferrer">
              eBird API Terms of Use
            </a>
            .
          </li>
        </ul>
      </div>

      <div className="card">
        <h3>2. Street Map &amp; Audubon Circle Search (No API Keys Needed)</h3>
        <ul className="help-list">
          <li>
            <strong>Street Map (OpenFreeMap):</strong> Uses free{' '}
            <a href="https://openfreemap.org" target="_blank" rel="noreferrer">
              OpenFreeMap
            </a>{' '}
            vector tiles built from OpenStreetMap data, with no key or registration. Satellite imagery
            is not offered, because Esri&apos;s World Imagery terms require Esri software or an ArcGIS subscription.
          </li>
          <li>
            <strong>Audubon Circle Lookup:</strong> Searches Audubon&apos;s list of count circles by
            circle code (e.g., <code>MNBL</code>) or name (e.g., <code>Bloomington</code>). The list
            and each circle&apos;s count date and leaders come from the CBC data server, which reads
            Audubon&apos;s Christmas Bird Count site. The browser keeps the list and checks for a new one
            once a year. Adding a circle from this list also brings in the area outlines the count entered on
            its Audubon circle page, with their names, as the circle&apos;s areas. A circle already in My Circles
            never takes areas from Audubon; import a KML, KMZ, or GeoJSON file on its map instead. For official compiler
            registration details, visit{' '}
            <a href="https://cbc.audubon.org/en/join" target="_blank" rel="noreferrer">
              cbc.audubon.org/en/join
            </a>
            .
          </li>
          <li>
            <strong>Map for Your Website:</strong> On the Map tab, under <strong>Share map</strong>,{' '}
            <strong>Copy HTML</strong> or{' '}
            <strong>Download HTML</strong> makes a live map of your circle and its areas, with their labels, for your
            count&apos;s website. Paste the HTML into an HTML or embed block, or upload the file and show it in an
            iframe. It needs no key or account, and no server of yours. Under the map, it says it was made with CBC
            Circle Manager, with a link to the app. The areas are written into it, so after you change them, make it
            again. To show eBird hotspots and recent and notable sightings too, load eBird data on
            the map first. The map includes what is loaded, with the time it came from eBird and a link to eBird.org.
            It includes the iNaturalist sightings loaded too, each with its observer and license, with the time they
            came from iNaturalist and a link to iNaturalist. It leaves out an iNaturalist sighting marked all rights
            reserved, since its observer has not licensed it for another site. Those points are a snapshot: for newer
            sightings, load eBird data again and make the map again.
          </li>
        </ul>
      </div>

      <div className="card">
        <h3>3. Where Your Data Lives, Privacy &amp; Backups</h3>
        <ul className="help-list">
          <li>
            <strong>Zero server storage:</strong> Your volunteer roster, notes, and favorite circles stay on
            your computer, in a local PostgreSQL database (PGlite). No outside server ever gets them.
          </li>
          <li>
            <strong>In this browser (the default):</strong> the database sits in this browser&apos;s
            IndexedDB. Clearing site data, or moving to another browser or laptop, leaves it behind.
          </li>
          <li>
            <strong>Local database server:</strong> the database sits in a folder on your computer,{' '}
            <code>cbc-local-db</code> in your home folder. It survives clearing browser data and reinstalling
            the app, and every browser on this computer sees the same data. To start it, download the
            program for your computer from the{' '}
            <a href={SERVER_DOWNLOADS_URL} target="_blank" rel="noreferrer">
              latest server release
            </a>{' '}
            and run it from a terminal in the download folder. The downloads are not signed, so the first start
            takes one extra step:
            <ul className="help-list">
              <li>
                <strong>Windows</strong> (<code>cbc-local-db-windows-x64.exe</code>): if Windows says it protected
                your PC, click <strong>More info</strong>, then <strong>Run anyway</strong>.
              </li>
              <li>
                <strong>Mac</strong> (<code>cbc-local-db-macos-arm64</code> for Apple Silicon,{' '}
                <code>cbc-local-db-macos-x64</code> for Intel): in Terminal, run <code>chmod +x</code> and{' '}
                <code>xattr -d com.apple.quarantine</code> on the file once.
              </li>
              <li>
                <strong>Linux</strong> (<code>cbc-local-db-linux-x64</code> or <code>cbc-local-db-linux-arm64</code>):
                run <code>chmod +x</code> on the file once.
              </li>
            </ul>
            With{' '}
            <a href="https://nodejs.org" target="_blank" rel="noreferrer">
              Node.js
            </a>{' '}
            22.18 or later, <code>{SERVER_COMMAND}</code> starts the same server. Leave the terminal open
            while you use the app. It prints an address and a token: choose{' '}
            <strong>Local database server</strong> below, enter both, keep <strong>Copy my circles</strong>{' '}
            checked the first time, and click <strong>Switch</strong>. Chrome and Edge ask whether this site may
            reach devices on your local network, and Firefox may ask too: allow it. Safari blocks a web page from
            reaching the server, so use Chrome, Edge, or Firefox. Switching turns Auto-Save off, because its file
            holds the data from where you were; turn it on again and pick a file.
          </li>
          <li>
            <strong>psql and other Postgres tools:</strong> while the server runs, connect with{' '}
            <code>psql postgresql://postgres@127.0.0.1:5481/postgres</code>, or enter that address in a tool
            such as DBeaver or pgAdmin. Changes there show in the app after a reload. While a transaction you
            began there is open, the app waits for it; end it with <code>COMMIT</code> or{' '}
            <code>ROLLBACK</code>.
          </li>
          <li>
            <strong>Server not running:</strong> the app says so instead of showing the copy in this browser.
            Start the server and reload, or switch back to <strong>In this browser</strong>.
          </li>
          <li>
            <strong>Back up regularly:</strong> use <strong>Export Backup</strong> in the top bar after
            importing or updating your roster. A backup also moves your circles to another computer.
          </li>
        </ul>
        <DataStoreSettings current={dataStore} currentDb={db} confirm={confirm} />
      </div>

      <div className="card">
        <h3>4. CBC Scout for Field Counters</h3>
        <p>
          <a href={CBC_SCOUT_URL} target="_blank" rel="noreferrer">
            CBC Scout
          </a>{' '}
          is a phone app for your field counters. It shows a counter their area on a map, where they are,
          and what&apos;s been seen nearby, and it records the party&apos;s hours and distance.
        </p>
        <ul className="help-list">
          <li>
            <strong>Install:</strong> open <code>{CBC_SCOUT_URL}</code> on the phone. On iPhone and
            iPad, tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>. In Safari, if Share is
            not on the toolbar, tap <strong>•••</strong> by the address bar first. CBC Scout shows the full steps
            under <strong>How to install</strong>. On
            Android, in Chrome, tap <strong>Install</strong> on the bar at the top of CBC Scout, once
            Chrome offers it. It also works in a plain browser tab. On iPhone and iPad, the home screen app
            keeps its own storage, apart from the browser. The area active in the browser tab when the counter
            adds the app should come along. If it is not there, the counter loads it in the app with{' '}
            <strong>Paste link</strong> or <strong>Scan QR code</strong>.
          </li>
          <li>
            <strong>eBird key:</strong> the area, map, notes, and count work without one. Sightings and
            hotspots need it, unless the counter&apos;s circle has shared eBird lists: without either, the{' '}
            <strong>Sightings</strong> and <strong>Hotspots</strong> tabs show <strong>Add eBird key</strong>. Get one as in section 1, paste it, and tap{' '}
            <strong>Save key</strong>. To change it later, open the menu and tap <strong>eBird key</strong>. The web app, CBC Scout, and Birdspotter share one saved
            key, but only in the same browser on the same device, so a counter&apos;s phone needs it entered
            once.
          </li>
          <li>
            <strong>Send an area:</strong> open an area and click <strong>Share Area</strong>. Send the
            link, or show its QR code on your screen. The counter opens the link, or opens{' '}
            <strong>Your areas</strong> from the menu and taps <strong>Paste link</strong> or{' '}
            <strong>Scan QR code</strong>. CBC Scout keeps every area it loads, one active at a time.
            The link carries the area leader&apos;s contact and the <strong>Note for counters</strong> you save
            on the area&apos;s page, such as where to meet or which feeders they may visit. Anyone with the link
            can read the note. To keep the link short, the web app stores the area&apos;s outline on the CBC data
            server, and the link carries a short code for it; nothing else about the area or its people goes to the
            server. CBC Scout reads the outline by its code once, when the link is opened, and keeps the area on the
            phone. When the outline cannot be stored, Share Area makes the full-length link, which carries the
            whole outline, and says so. To send every area at once, use <strong>All Areas</strong>.
          </li>
          <li>
            <strong>Send every area:</strong> use <strong>Area Links for CBC Scout</strong> at the top of{' '}
            <strong>All Areas</strong>, or click <strong>Share area links</strong> under <strong>Share map</strong>{' '}
            on the Map tab, which also lists every link. <strong>Show QR codes</strong> shows one area&apos;s name and
            QR code at a time, large enough for a counter to scan from your screen, with <strong>Previous</strong> and{' '}
            <strong>Next</strong> to move between areas. <strong>Download CSV</strong> saves one row per area, and <strong>Copy Links</strong>{' '}
            copies each area&apos;s name and link, one per line, to paste into an email. Each link is the one{' '}
            <strong>Share Area</strong> makes. <strong>Leave out phone numbers</strong> starts ticked here,
            since links often get posted or passed around. An area with no link, such as one with no saved
            outline, is listed with the reason, and the rest still go out.
          </li>
          <li>
            <strong>Results email:</strong> click <strong>Edit Circle Info</strong> and set{' '}
            <strong>Results Email</strong> to the inbox where you want party effort. Area links and QR codes carry
            this address, so share an area again after you change it. Leave it empty and the links carry none. It
            must be one plain address, like <code>results@example.com</code>.
          </li>
          <li>
            <strong>How counters send their effort:</strong> in <strong>Edit Circle Info</strong>, pick one.
            Area links carry the choice, so share an area again after you change it.
            <ul>
              <li>
                <strong>Email</strong>, the default: <strong>Share effort</strong> opens a new email to your
                results email with the party&apos;s effort as text. With no results email, it opens the
                counter&apos;s share sheet with the same text, and the counter picks mail, a text message, or another
                app.
              </li>
              <li>
                <strong>Web form or site:</strong> paste an address that starts with <code>https://</code>.{' '}
                <strong>Share effort</strong> opens it in the counter&apos;s browser. Placeholders in the address,
                such as <code>{'{area}'}</code>, <code>{'{date}'}</code>, <code>{'{hours}'}</code>, and{' '}
                <code>{'{foot_miles}'}</code>, are replaced with the counter&apos;s effort first; the form lists
                them all. To make one in Google Forms, choose <strong>Get pre-filled link</strong>, type a
                placeholder in each field, and copy the link. For a date, time, or number question, enter any
                answer, then replace it in the copied link with the placeholder. Microsoft Forms, JotForm,
                Survey123, and any site that reads its fields from the address work the same way. An address with no
                placeholders just opens.
              </li>
              <li>
                <strong>Don&apos;t share:</strong> CBC Scout shows no <strong>Share effort</strong> button.
              </li>
            </ul>
          </li>
          <li>
            <strong>Map:</strong> the circle and the area&apos;s outline. Tap the location button to show
            where you are and whether you&apos;re in your area, outside it, or outside the circle.
          </li>
          <li>
            <strong>Sightings:</strong> notable sightings and recent sightings in your area, with or without
            location. With location on, they are nearest first, and each place has its distance and its direction
            past a tenth of a mile (160 meters). With it off, they are newest first. Each place has a
            directions button (an arrow) that opens Apple Maps on iPhone and iPad, or Google Maps elsewhere.
            Notable sightings include reports still waiting for review. One an eBird reviewer has confirmed
            is marked <strong>Notable, confirmed</strong>. These sightings are recent eBird and iNaturalist reports,
            there to help counters know what to look for on count day. They are not count records: only what a
            count&apos;s own parties find counts.
          </li>
          <li>
            <strong>Hotspots:</strong> <strong>Hotspots to visit</strong> in your area, ranked by the species
            reported there. Tap a hotspot&apos;s species count to see which species, each linked to its eBird
            checklist.
          </li>
          <li>
            <strong>Notes:</strong> the active area&apos;s name, its leaders, and your note for counters.
          </li>
          <li>
            <strong>Party hours and distance:</strong> <strong>Start count</strong> records the route and
            sorts each stretch into travel by vehicle or by foot. After <strong>Stop count</strong>,{' '}
            <strong>Share effort</strong> sends the effort the way you chose in <strong>Edit Circle Info</strong>.
            By email, the message has the circle and area in the subject and the party&apos;s line of the count
            sheet as the body, and the counter&apos;s own mail app sends it. With no results email in the area link,
            the counter&apos;s share sheet sends the same text by any app they pick. Each distance line names its unit, miles or km, as the counter set it in CBC Scout; the web app
            turns km into miles. Paste the whole
            message under <strong>Add Party From CBC Scout</strong> on the Awaiting Results page (click the Awaiting Results card), check what it read, and save it. Each paste adds a
            party, so if a party sent its effort twice, remove the older copy on the area&apos;s page. A message
            missing a line the count sheet needs is refused, and the error names the line. The area&apos;s page
            sums the area&apos;s parties.
          </li>
          <li>
            <strong>Settings:</strong> in the menu, choose how often to check eBird for new sightings:
            every 15 minutes, half hour, hour, or 2 hours. Hotspots don&apos;t follow this setting: CBC
            Scout uses a copy saved in the last 6 hours. <strong>Show distances in</strong> picks miles or
            kilometers; until the counter changes any setting, it follows the phone&apos;s region: miles in the US,
            kilometers everywhere else.
          </li>
          <li>
            <strong>No signal:</strong> CBC Scout opens with no signal once it has opened with a signal
            since its last update. It shows the active area, your location, and the count session. The
            street map may be blank, and checking eBird needs a signal. With no signal, the lists show
            the eBird data last loaded for the active area, with the time it was fetched, until it is 6
            hours old. Data loaded today stays until a signal returns or the day ends.
          </li>
          <li>
            <strong>Privacy:</strong> the phone keeps the eBird key, saved areas, settings, whether
            location tracking is on, the count session and its route, the saved street maps, CBC Scout&apos;s
            own files, and recent eBird results.
            CBC Scout sends the key, the place to search, and the days back to eBird. The place is the
            circle&apos;s center when an area is loaded, or your location when none is. With an area shape
            loaded, it also sends the area&apos;s middle with a distance that covers it, and the eBird ID of
            each hotspot in the area with a report in the days back. It sends map views
            to OpenFreeMap. GitHub, which hosts the site, sends CBC Scout&apos;s files. Each of them sees
            the phone&apos;s IP address. Nothing goes to any other server. The area data sits after the{' '}
            <code>#</code> in the link, so opening the link sends it to no server; a short link sends only its outline
            code to the CBC data server, once, to read the area&apos;s outline. On iPhone and iPad, a browser
            tab keeps the active area, with any leader&apos;s name, phone, or email in the link, in a cookie for up
            to 7 days, so the area can come along to the home screen app. The phone sends that cookie to GitHub with
            each request for CBC Scout&apos;s files. The{' '}
            <a href={PRIVACY_URL} target="_blank" rel="noreferrer">
              privacy page
            </a>{' '}
            has the full list for CBC Scout and Birdspotter.
          </li>
        </ul>
      </div>

      <div className="card">
        <h3>5. Birdspotter for Any Birder</h3>
        <p>
          <a href={BIRDSPOTTER_URL} target="_blank" rel="noreferrer">
            Birdspotter
          </a>{' '}
          is a phone app for any birder, with no count to set up. It shows a map of where you are and lists
          recent sightings, notable sightings, and eBird hotspots around you, each with its distance,
          direction, and a directions button (an arrow). <strong>Hotspots</strong> lists hotspots
          worth a stop. It has no areas, count sessions, or hours and distance. Install it from{' '}
          <code>{BIRDSPOTTER_URL}</code> the same way as CBC Scout. In <strong>Settings</strong>, choose
          how often to check eBird, miles or kilometers, and how far around you to search, from 2 to 25
          miles (3 to 40 km). Its settings are its own, apart from CBC Scout&apos;s.
        </p>
      </div>

      <div className="card">
        <h3>6. Questions, Ideas &amp; Feedback</h3>
        <p>
          Something confusing, broken, or missing? Have an idea that would help your count? Tell me on{' '}
          <a href={DISCUSSIONS_URL} target="_blank" rel="noreferrer">
            GitHub Discussions
          </a>
          . You need a free GitHub account to post. Please don&apos;t post volunteer names, emails, or backup
          files there: it&apos;s public.
        </p>
      </div>

      <div className="card">
        <h3>7. Data and Credits</h3>
        <DataCreditsList credits={MANAGER_CREDITS} />
      </div>

      <div className="card">
        <h3>8. About</h3>
        <About />
      </div>
    </div>
  );
}

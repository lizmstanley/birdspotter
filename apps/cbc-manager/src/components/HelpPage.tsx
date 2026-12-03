import { useState } from 'react';
import { About } from '@birdspotter/birding-core/About.tsx';
import {
  EBIRD_KEY_REQUEST_URL,
  isSendableEbirdKey,
  UNSENDABLE_KEY_TEXT,
} from '@birdspotter/birding-core/ebird.ts';
import type { CbcDb } from '../db/cbcDb';
import type { DataStore } from '../services/dataStore';
import { CBC_SCOUT_URL, BIRDSPOTTER_URL } from '../services/shareApp.ts';
import type { ConfirmDialogConfig } from './ConfirmDialog';
import { DataStoreSettings } from './DataStoreSettings';

export const DISCUSSIONS_URL = 'https://github.com/lizmstanley/birdspotter/discussions';
// The privacy page sits at the site root, two folders above cbc/manager/.
const PRIVACY_URL = `${import.meta.env.BASE_URL}../../privacy/`;
const SERVER_COMMAND = 'npx @lizmstanley/cbc-local-db';
const SERVER_DOWNLOADS_URL = 'https://github.com/lizmstanley/birdspotter/releases?q=cbc-local-db&expanded=true';

interface Props {
  /** The saved eBird API key, or empty. */
  ebirdApiKey: string;
  /** Saves the key for every circle; an empty string removes it. */
  onSaveEbirdKey: (key: string) => void;
  /** Where the data lives on this page load. */
  dataStore: DataStore;
  /** The database opened from `dataStore`. */
  db: CbcDb;
  confirm: (config: ConfirmDialogConfig) => void;
}

export function HelpPage({ ebirdApiKey, onSaveEbirdKey, dataStore, db, confirm }: Props) {
  const [draftKey, setDraftKey] = useState(ebirdApiKey);
  const [isUnsendable, setIsUnsendable] = useState(false);
  const isChanged = draftKey.trim() !== ebirdApiKey;

  return (
    <div className="stack">
      <div className="card">
        <h2>API Keys &amp; Setup Guide</h2>
        <p className="muted">
          CBC Circle Manager runs on your computer with no central server. Only{' '}
          <strong>one free API key</strong> (eBird) is needed to load live hotspots and recent
          sightings.
        </p>

        <h3>1. eBird API Key (Required for Hotspots &amp; Recent Sightings)</h3>
        <ol className="help-steps">
          <li>
            Sign in to your free eBird / Cornell Lab account and open the{' '}
            <a href={EBIRD_KEY_REQUEST_URL} target="_blank" rel="noreferrer">
              eBird API Key Request Page (ebird.org/api/keygen)
            </a>
            .
          </li>
          <li>
            Fill out the brief form (for <em>Project / Intended Use</em>, enter something like{' '}
            <code>Personal Christmas Bird Count circle scouting and hotspot mapping</code>).
          </li>
          <li>
            Cornell Lab issues your personal key immediately. Copy it, paste it into the box below, and
            click <strong>Save Key</strong>. One key works for every circle and for scouting.
          </li>
          <li>
            Your key is saved only in your browser&apos;s <code>localStorage</code> and sent
            directly from your browser to <code>api.ebird.org</code>.
          </li>
          <li>
            This web app saves eBird results in this browser: hotspots for the rest of the day and
            sightings for up to 6 hours, as eBird&apos;s terms allow. CBC Scout checks for new sightings
            more often (see section 4). Bird data comes from{' '}
            <a href="https://ebird.org" target="_blank" rel="noreferrer">eBird.org</a> under the{' '}
            <a href="https://www.birds.cornell.edu/home/ebird-api-terms-of-use/" target="_blank" rel="noreferrer">
              eBird API Terms of Use
            </a>
            .
          </li>
        </ol>

        <div className="ebird-bar">
          <input
            type="password"
            aria-label="Your eBird API key"
            placeholder="Paste your eBird API key"
            autoComplete="off"
            value={draftKey}
            aria-invalid={isUnsendable}
            aria-describedby={isUnsendable ? 'ebird-key-error' : undefined}
            onChange={(e) => {
              setDraftKey(e.target.value);
              setIsUnsendable(false);
            }}
          />
          <button
            type="button"
            className="btn-primary"
            disabled={!isChanged || !draftKey.trim()}
            onClick={() => {
              if (isSendableEbirdKey(draftKey)) onSaveEbirdKey(draftKey);
              else setIsUnsendable(true);
            }}
          >
            Save Key
          </button>
          {ebirdApiKey && (
            <button
              type="button"
              title="Forget the key in this browser"
              onClick={() => {
                setDraftKey('');
                setIsUnsendable(false);
                onSaveEbirdKey('');
              }}
            >
              Remove Key
            </button>
          )}
          <span className="muted">{ebirdApiKey ? 'A key is saved.' : 'No key saved yet.'}</span>
        </div>
        {isUnsendable && (
          <p id="ebird-key-error" className="error-box" role="alert">
            {UNSENDABLE_KEY_TEXT}
          </p>
        )}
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
            and each circle&apos;s count date and compiler come from the CBC circles service, which reads
            Audubon&apos;s Christmas Bird Count site. The browser keeps the list and checks for a new one
            once a day. For official compiler
            registration details, visit{' '}
            <a href="https://cbc.audubon.org/en/join" target="_blank" rel="noreferrer">
              cbc.audubon.org/en/join
            </a>
            .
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
            iPad, in Safari, tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>. On
            Android, in Chrome, tap <strong>Install</strong> on the bar at the top of CBC Scout, once
            Chrome offers it. It also works in a plain browser tab. On iPhone, the home screen app keeps its
            own storage, apart from Safari.
          </li>
          <li>
            <strong>eBird key:</strong> the area, map, notes, and count work without one. Sightings and
            hotspots need it: the <strong>Sightings</strong> and <strong>Hotspots</strong> tabs show{' '}
            <strong>Add eBird key</strong> until one is saved. Get one as in section 1, paste it, and tap{' '}
            <strong>Save key</strong>. To change it later, open the menu and tap <strong>eBird key</strong>. The web app, CBC Scout, and Birdspotter share one saved
            key, but only in the same browser on the same device, so a counter&apos;s phone needs it entered
            once.
          </li>
          <li>
            <strong>Send an area:</strong> open an area and click <strong>Share Area</strong>. Send the
            link, or print or show its QR code. The counter opens the link, or opens{' '}
            <strong>Your areas</strong> from the menu and taps <strong>Paste link</strong> or{' '}
            <strong>Scan QR code</strong>. CBC Scout keeps every area it loads, one active at a time.
            The link carries the area leader&apos;s contact and the <strong>Note for counters</strong> you save
            on the area&apos;s page, such as where to meet or which feeders they may visit. Anyone with the link
            can read the note.
          </li>
          <li>
            <strong>Results email:</strong> click <strong>Edit Circle Info</strong> and set{' '}
            <strong>Results Email</strong> to the inbox where you want party effort. Leave it empty to use the
            compiler email. Area links and QR codes carry this address, so share an area again after you change
            it. It must be one plain address, like <code>results@example.com</code>. A compiler email that lists
            two people is left out of the link.
          </li>
          <li>
            <strong>Map:</strong> the circle and the area&apos;s outline. Tap the location button to show
            where you are and whether you&apos;re in your area, outside it, or outside the circle.
          </li>
          <li>
            <strong>Sightings:</strong> notable sightings and recent sightings in your area, nearest first. They show once location is on. Each place has its distance,
            its direction past a tenth of a mile (160 meters), and a
            directions button (an arrow) that opens Apple Maps on iPhone and iPad, or Google Maps elsewhere.
            Notable sightings include reports still waiting for review. One an eBird reviewer has confirmed
            is marked <strong>Notable, confirmed</strong>.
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
            <strong>Share effort</strong> opens a new email to your results email, with the circle and area in
            the subject and the party&apos;s line of the count sheet as the body. The counter&apos;s own mail app
            sends it. <strong>Share another way</strong>, or an area link with no results email, sends the same
            text through the phone&apos;s share sheet, or copies it. Each distance
            line names its unit, miles or km, as the counter set it in CBC Scout; the web app turns km into
            miles. Paste the whole message under <strong>Add Party From CBC Scout</strong> on the Awaiting
            Results page (click the Awaiting Results card), check what it read, and save it. Each paste adds a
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
            hours old, as eBird&apos;s terms allow. Older data is not shown.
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
            <code>#</code> in the link, so it never reaches a server. The{' '}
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
        <h3>7. About</h3>
        <About />
      </div>
    </div>
  );
}

# Design

## Problem

A Christmas Bird Count compiler runs a count for one or more circles. They track volunteers, season records, area assignments, notes, and results. The data is personal: names and emails of volunteers. Compilers work in spreadsheets and email, and the tools they have do not know about seasons or areas.

## Constraints

- Volunteer data must stay on the compiler's computer.
- No budget for a server, hosting, or API keys.
- Each compiler uses it a few weeks a year, so it must be easy to open again after months.
- Circles differ. One person may compile several.

## Decisions

### Postgres in the browser (PGlite, IndexedDB)

No server means no volunteer data to host, secure, or leak, and no running cost. The data is relational with business rules, so a real SQL engine fits better than JSON in local storage.

Rejected:
- localStorage or a JSON blob: no constraints, no views, rules end up scattered in UI code.
- SQLite WASM: also works. PGlite gives the same Postgres features used in server work (partial unique indexes, composite foreign keys, enums, citext), so the schema moves to a server unchanged.
- A hosted backend: needs auth, hosting, and a privacy policy for volunteer data.

Trade-off: data lives in one browser. Export Backup and Auto-Save cover that. Clearing site data loses the roster unless a backup exists.

### Optional local database server

A compiler on a computer can keep the data in a folder they own instead: `npx @lizmstanley/cbc-local-db`, or a one-file download for Linux, macOS, or Windows, runs PGlite with `citext` on `127.0.0.1` only. It survives clearing browser data, works from any browser on that computer, and `psql` or a GUI tool can read and edit the same data. In-browser storage stays the default. The Help tab's **Where your data lives** picks one; the choice, address, and token sit in `localStorage` (`cbc_manager_data_store`), and `openCbcDb.ts` builds the client for it on page load. Switching checks the server, offers to copy the circles with the backup export and import, asks before replacing circles the target already has, then reloads the page.

- **HTTP, one call per statement.** The app's `HttpDbClient` implements `DbClient`, so `CbcDb`, migrations, and every query module run unchanged; the server holds no schema. `transaction` runs app code between statements, so a transaction can't go as one batch: `/begin` opens PGlite's own `transaction()` and keeps it open by id until `/commit` or `/rollback`. One with no call for 30 seconds rolls back, so a closed tab never holds the database.
- **One session, one gate.** PGlite is one Postgres session, and pglite-socket runs each `psql` message under PGlite's query lock only, so a `psql` statement could land inside an app transaction. The server hands pglite-socket a view whose `runExclusive` first takes the server's gate, and keeps it while the socket session is inside a transaction. An app transaction holds the same gate from begin to end, and each app call outside one takes it for that call. So neither side's statements land in the other's transaction. An app call that waits 10 seconds on a `psql` transaction gets a busy reply, and the app names the cause. Up to 8 socket connections, since GUI tools open several.
- **Dates on the wire.** JSON keeps every value PGlite returns but `Date`. The server sends each `Date` as `{"$date": <epoch ms>}` and the client rebuilds it, so screens get what in-browser PGlite gives them. The integration suites run against both clients (`npm run test:local-db`).
- **Access.** Every call needs the token the server makes on first start, saves in the data folder readable by its owner only, and prints. CORS answers only the hosted site (`https://lizstanley.com`, and GitHub Pages' `lizmstanley.github.io`) and the dev and preview origins, and agrees to Chrome's local network check. The `psql` port has no password, like a local Postgres with trust auth: any program of any user on the computer can reach it.
- **Versions.** `/health` reports an API version; the app refuses one below `MIN_SERVER_API_VERSION` and names the one it needs. The server is its own npm package with its own release-please entry and `cbc-local-db-v*` tags, published by `release.yml` with npm trusted publishing. It imports nothing from the other workspaces.
- **Downloads.** `bun build --compile` makes one program per OS from one Linux runner (`scripts/build-local-db-binaries.ts`), so a user needs no Node. Bun cannot hand PGlite the files it loads from beside its code, so the build embeds `pglite.wasm`, `initdb.wasm`, `pglite.data`, and `citext.tar.gz`, and `binary.ts` passes them to PGlite. PGlite streams an extension bundle from a real file, so `openPglite.ts` copies `citext.tar.gz` to a temp folder while PGlite starts. `local-db-binaries.yml` smoke-tests each download on its own OS, then `release.yml` attaches them to the `cbc-local-db-v*` release. They are unsigned: Bun's macOS output carries the ad-hoc signature Apple Silicon needs, and the Help tab gives the one-time step past each OS's warning. Signing costs an Apple Developer ID and a Windows certificate; add it if users get stuck.
- **Browsers.** Chrome, Edge, and Firefox treat `http://127.0.0.1` as secure, so the Pages site may call it; Chrome and Edge ask the user first. Safari blocks it as mixed content (WebKit bug 171934).

Rejected: a real Postgres install, which users must install and lacks PGlite's exact version and extensions; a root `npm run` script alone, which needs a clone of the monorepo; a WebSocket client, which adds a reconnect path; read-only `psql`; telling users to use `psql` only while the app is idle; saving a PGlite dump to a picked file, which gives other tools no live database.

### Rules live in the database

- One active circle: partial unique index.
- One current season per circle: partial unique index.
- Everything is scoped by `circle_code`, with composite foreign keys so a row cannot point at another circle's area.
- Business views hold the rules: `v_open_areas`, `v_needs_reminder`, `v_possible_outreach`, `v_current_assignments`, `v_area_party_totals`.

Why: one definition of "open area" or "needs a reminder", tested once, used by every screen. The integration tests assert these rules against real Postgres.

Cost: changing a view's columns needs a drop and recreate. Views are re-applied on every start (`apps/cbc-manager/db/views.sql`).

### Versioned migrations

`apps/cbc-manager/db/migrations/NNN_name.sql` files run once each, in order, each in a transaction with its `schema_version` row. A failure rolls back that step. A database newer than the app is refused (`SchemaTooNewError`) instead of being altered.

Databases from before versioning are detected and adopted: migration 001 is recorded as applied, then the idempotent catch-up migration 002 runs. The first single-circle format is moved into a circle named `LEGACY` in one transaction.

Rejected: checking for columns in application code on every start. Each schema change added another branch and none were tested.

### Bring your own eBird key

The key stays in the browser and goes only to eBird. No key is stored by the app's host, and there is no shared quota to exhaust. Scouting a circle does not need a key.

One exception. With no key and an area link loaded, CBC Scout asks the CBC data server for `GET /ebird/<circle code>`. The server answers for the circles it serves, on any day, with hotspots, sightings, and notable sightings across the circle over the last 7 days. The app saves the lists under the same `cbc_ebird_cache:` rules, for 6 hours at most, and trims them to the area as it does keyed data. It has no refresh timer. It asks again once the phone's lists are 6 hours old or the local day ends, and after a "none" answer at midnight, so an app left open never shows lists past either. With no signal, it holds lists saved today until the day ends, under the same hold date as keyed data, marks them as a no-signal copy, and asks again when the phone comes back online or into view. It has no closer look, days-back choice, or places of one species, since each needs eBird calls the lists do not hold: a species whose newest report in the circle is outside the area does not show. Any other answer leaves the panels asking for a key; a failed read tries again when the phone comes back online or into view. A counter with a key never asks for the lists.

Rejected: the lists in the area link, which must fit one QR code and would be stale by count day.

### eBird hotspots are kept for the day, sightings for 6 hours

Each eBird response is saved in `localStorage` under the local date and the request URL. A hotspot request runs at most once a day. A sighting copy, regular or notable, is used for 6 hours at most, so the sightings shown stay fresh. eBird's terms set no cache limit; the 6 hours is the app's choice. Hotspots are places, not observations, so they keep the day rule in the web app. CBC Scout fetches sightings sooner, once the saved copy is older than its refresh interval, or past any saved copy when the person taps Refresh sightings, and takes hotspot copies up to 6 hours old, since it shows saved data with no signal under the same rules as sightings. When a request fails for lack of signal (a failed connection or the fetch timeout), the fetch falls back to a saved copy up to 6 hours old, from today or the day before, and marks it as a no-signal copy; an eBird error response does not fall back. A caller may name a hold date: on that local date the fallback takes the day's copy at any age, past its expiry, and the lists keep data fetched that day with no signal until the day ends. CBC Scout names today's local date, updated at midnight, so a counter out of signal keeps the day's lists whatever is active; Birdspotter names none. A fetch that succeeds is saved and read under the 6-hour rule again, and copies are still dropped only on save, which needs a signal. A key with a character the browser cannot send in a header fails as a key problem before the saved copy is read, since `fetch` would reject it with the same `TypeError` as a dropped signal; `new Headers` decides, so the app keeps no character list. A rejected key drops that request's copies, and CBC Scout drops the rows it holds, so no signal never brings back data fetched under an earlier key. CBC Scout keeps each list's fetch time, shows it with no signal, and drops a list once it is 6 hours old, or on the hold date, at midnight. The URL holds the center, radius, and day range, and never the key. Writing a new copy drops sighting copies past 6 hours, except today's on the hold date, copies from the day before once 6 hours old, and every copy from earlier days. Storage stays bounded to one day of hotspot requests plus up to 6 hours of the day before, and 6 hours of sighting requests, or on the hold date the whole day's, and a save just past midnight keeps the evening copies the no-signal fallback reads. Errors and responses that fail validation are not saved, and a saved copy is validated again on read.

Rejected: a hold only on a found circle's count date. Counts and scouting trips run on other days too, and an area link carries no count date.

Rejected: a PGlite table. The data is a disposable copy of eBird's, not circle data, so it stays out of backups and migrations.

Every place that shows eBird data credits eBird.org with a link, as the eBird API Terms of Use require: the lists, the map's credits (the places source's `attribution`), the web app's popups, its KML export, and the website map's credits and popups. Each app's About (the web app's Help) lists its sources from `dataCredits.ts`; the Christmas Bird Count credit sits in `audubonCircles.ts`, word for word as Audubon's CBC Data Terms of Use require, so only apps that show circle data list it.

### Import rules

- Audubon imports never overwrite existing people or season records.
- A file value that is missing keeps the stored value.
- The current list is what the compiler says it is. Reminders follow it once one exists.
- Importing the same file twice changes nothing.

These are product decisions made by the compiler's needs. The integration tests pin them.

### Seasons

Audubon sets the count window every year (Dec 14 to Jan 5), so the app has no "start season" action. A season is named for the year its window opens. The app treats a season as current from September of that year until the next September, because results arrive for months after the count. From September, a circle still on the previous season is offered a move to the new one. The compiler can decline for now.

Data is organized by season where it differs each year:
- Participations (RSVP, area, counter type, availability, a travel choice that overrides the person's usual one, and companion links) and notes with a year. A companion link joins two participations of one season, stored once with the lower id first.
- Results received: `area_results`, one row per area and season. A new season starts empty and old seasons keep their record.
- Parties: `parties`, one row per party (a phone or a paper report) and season, keyed by party ID. The area effort is a view over them, so fixing or removing one party fixes the area effort. Participants are summed over parties, so a person in two parties counts twice. A new season starts empty. A party can hold its route, a GeoJSON MultiLineString with one line per track, in `route_geojson`, as area outlines are held. Editing the party's effort keeps the route. Routes came only from the party code older CBC Scout versions shared; a party pasted now comes from the text lines with a new party ID and no route, so each paste adds a party and the compiler removes a duplicate by hand.
- Count date: kept on the circle for the current season, saved onto the season when it ends. It must be a real day in the season's window, Dec 14 to Jan 5. A date from Audubon outside the window is not used.

Data that carries over: people, areas, pinned notes. At rollover the compiler chooses whether last season's assignments carry over. Confirmed and undecided people who had an area keep it, with RSVP reset to no response, and with no availability, travel choice, or companion links. Everyone else has no record yet and shows up for a reminder.

Awaiting Results starts tracking on count day. If no count date is set yet, it starts Dec 14.

### Static hosting

The site is static files on GitHub Pages. The home page at the site root leads with Birdspotter at `app/`; the CBC page at `cbc/` links to the circle manager at `cbc/manager/` and CBC Scout at `cbc/scout/`. An installed app's scope covers every path under it, so no app sits at the root or at `cbc/`: Birdspotter installed at the root would cover CBC Scout, and an area link could open in Birdspotter's window on Android. The two pages are plain HTML with no manifest, so neither installs. Each app builds into its own folder with its own base, so `import.meta.env.BASE_URL` is the app's address and each service worker's scope is that folder. Audubon's site sends no CORS headers, so both CBC apps read circles from the CBC data server, which reads Audubon's site.

### CBC Scout opens with no signal

Count areas often have no signal, so CBC Scout's service worker saves the app's own files with the Cache API. It answers GET requests under its scope and every OpenFreeMap request (below); eBird passes through. Each request goes to the network first. A good response for the app's own files (status 200, same origin, no redirect) is saved; map responses never are. The page is revalidated, so a saved page never holds back a release when the network answers. If the network fails, or has not answered in 4 seconds, the saved copy is served, page and built files alike. A page served from the save loads its built files from the save at once, so a weak signal costs one 4-second wait, not one per file, and the app opens as the previous release at worst. With no saved copy it waits for the network. The open that installs the worker loads before the worker controls it, so installing fetches and saves the current release.

The saved page is replaced only once every built file it loads is saved, and the previous release's built files are removed only after that, so a signal lost mid-update leaves the previous release able to open. The worker reads the asset list from the new page itself, so the app code takes no part. A file only script names is not on that list, so MapLibre's map worker starts from source held in the bundle (`mapWorker.ts`), not from a file of its own; Birdspotter's worker reads the same list. The cache has one name with a `cbc-scout-` prefix; a change to what it stores renames it, and activation removes the other `cbc-scout-` caches except saved street maps. It never touches other names, since the apps share the origin's caches.

Rejected: `vite-plugin-pwa` or Workbox precaching, a dependency and build plugin for a few lines of worker code; a build step that writes a precache list, since network first saves the same files on the first online open; cache first for built files, safe with hashed names but a second rule where one works; dropping the whole cache when a new page arrives, simpler, but a signal drop mid-update leaves nothing to open.

### Birdspotter opens with no signal

Birding spots often have a poor signal, so Birdspotter's worker follows CBC Scout's rules for the page and other files under its scope: network first, revalidated, the saved copy after a failure or 4 seconds, the release saved on install, and a new page saved only once all its built files are. Its one cache is named with a `birdspotter-` prefix, and activation removes only other `birdspotter-` caches. It saves no map: Birdspotter has no area to bound a street map download.

One rule differs. Built files under `assets/` are answered from the save first, and from the network only when not saved. Their names change with every build, so a saved one is never stale. With network first, each built file waits on the network again after the page does: on a weak signal that answers the page, up to 4 more seconds for the built files, and on a good signal a `304` round trip per file once the host's 10-minute cache lapses. Cache first leaves the page as the only wait. A page served from the save therefore needs no record of its client, as CBC Scout keeps. CBC Scout keeps network first for built files today.

### Area links carry a short outline code

A link that carries the whole outline runs to about 2,300 characters and looks broken in an email or text. So the circle manager stores the outline alone on the CBC data server (`outlineStore.ts`), which answers with a code from the outline's hash, and the link (format version 5) carries that code in place of the outline, beside the note, leaders, and other fields. The same outline always gets the same code, so sharing again stores nothing new. The outline stored is the one the full link would carry, simplified to fit a QR code, so the full link is the fallback: when storing fails, Share Area and All Areas hand out the full-length link and say why. CBC Scout fetches the outline once when it opens a short link, then saves the area as a full payload, so a saved area, the area cookie, and opening with no signal never depend on the server.

Rejected: random codes, which make every share a new entry; storing the note or leaders with the outline, which would put people's contacts on a server.

### An area comes along to the Home Screen on iPhone

iOS gives a Home Screen app its own storage, apart from the browser the area link opened in. Since iOS 17.2 it copies the site's cookies into the app once, at Add to Home Screen, and nothing else. So in an iPhone or iPad browser tab, CBC Scout keeps the active area's link payload in a cookie (`areaHandoff.ts`), renewed at each visit for 7 days and cleared when no area is active. The installed app reads it on start through the same checks as any area link, saves the area, and deletes its copy, so a later start can't bring back an area the counter removed. If saving fails, the cookie stays for the next start. An area link in the opening address stays the active area. The cookie names CBC Scout's folder as its path, so requests for the other apps never carry it. A payload too large for a cookie is not handed over, so the wording never promises the area is there. The cost is that the area, with any leader contact in it, goes to GitHub Pages with page requests; the privacy page says so. Android and desktop share storage with the installed app and write no cookie.

Rejected: a manifest whose `start_url` carries the area, since no source confirms iOS reads a manifest changed by script; and a cookie with every area, the eBird key, or settings, which sends more to the host than the counter's first need.

### Opening the app after an install on Android

After `appinstalled`, the install bar on Android shows **Open**. Chrome launches an app only on a tap. A plain link in the app's scope stays in the tab, because the page it is on is in that scope too, and an `https` intent resolves to Chrome itself and reloads the tab. The button opens an intent no app answers, with the page's own address as its fallback (`launchInstalledApp.ts`): Chrome looks for an installed app that covers a fallback address before it loads it, with no check on where the link came from. On Android 12 and later that needs Chrome 158. When it fails, Chrome loads the fallback in the tab, and the address ends in an empty `#`, so the open page and its state stay. The bar says to use the home screen if nothing happens. Desktop shows no bar after an install.

### CBC Scout saves an area's street map

A counter saves the active area's street map from **Your areas**, with a signal, before going out. The page, not the worker, runs the download (`offlineMap.ts`): it fetches OpenFreeMap's style, each source's TileJSON, the sprite at 1x and 2x, three glyph ranges (Latin, Latin Extended-A, punctuation) for each font the style's labels use, the shaded relief tiles to zoom 6, and every vector tile from zoom 0 to 14 that touches the bounding box of the area's outline. Vector tiles stop at 14 because the source has none above it; MapLibre overzooms. It reads the style rather than fixed URLs, since OpenFreeMap moves sources between its `planet` and `backup_planet` builds.

OpenFreeMap's terms allow offline downloads of at most 3,000 tiles and 50 MB each, at most 4 requests at a time, each started by the user, from an app it can identify. The download counts tiles before it fetches one and stops over 3,000. It counts bytes as stored, after the browser decompresses them, which is never less than the wire size, and stops before storing past 50 MB. It runs 4 requests at a time. Browsers do not let a page set `User-Agent`; OpenFreeMap confirmed that the `Referer` the browser sends identifies a web app, and asked for plain tile URLs with no added query parameter. One area is a few hundred tiles.

Each area's map is its own cache, `cbc-scout-map-v1:<circle>/<area>`, so removing an area drops only its map. The download deletes that cache first and writes a details entry (date, tile count, bytes) last; on failure it deletes the cache, so an area has a whole map or none, and the details entry is what tells the page a map is saved. The entry holds the box the map covers; when the compiler sends the area again with an outline in another box, the page removes the map, so a saved map never claims to cover ground it lacks. Otherwise a saved map stays until the counter removes it. On start, CBC Scout deletes each map whose area is no longer saved, such as one whose link it can no longer read, unless the browser blocked reading the saved areas.

The worker answers OpenFreeMap requests from the network and, once the network fails or has not answered in 4 seconds, from any saved map. It saves nothing itself, so coverage never depends on where the counter panned. Tile URLs carry a dated planet build, and the style and TileJSON URLs are the same for every area, so offline the worker serves whichever saved TileJSON it finds first. Vector tiles are therefore stored under a key without the build (`cbc-scout-saved/vector/{z}/{x}/{y}.pbf`), and the worker maps a request to that key the same way, so any saved TileJSON reaches every saved area's tiles. `offlineMap.ts` and `sw.js` each hold the key rule and the cache prefix, since the worker is a plain file outside the build. Attribution comes from the saved TileJSON, so it shows offline.

Rejected: saving tiles as the counter pans, which leaves parts of the area blank; a PMTiles extract per circle, which needs a build step and hosting; IndexedDB with a MapLibre custom protocol, which needs the style's URLs rewritten; the page telling the worker the active area, a message channel the build-free key makes unnecessary; downloading the whole circle, which can pass 50 MB in a dense city.

### Each circle picks how counters send their effort

Compilers collect party effort in different ways: some by email, some through a web form, some on paper. **Edit Circle Info** holds the choice, and the area link carries it, as it carries the results email, so CBC Scout needs no server to learn it. Email is the default and writes nothing into the link, so older links read as email. A link with no results email names no destination, so Share effort opens the phone's share sheet (`navigator.share`) and the counter picks mail, a text message, or any app; with no share sheet it copies the text. A count with no area, such as one on a found circle, has no link and shares the same way.

Rejected: mailing the first leader Audubon lists for a found circle, which sends effort to an address the compiler never chose; and a new email with no address, which leaves out counters who send effort by text.

A web form gets the effort through placeholders in its address, such as `{hours}`, which Scout fills with URL-encoded values before it opens the address. Google Forms' pre-filled links, Microsoft Forms, JotForm, Survey123, and most sites read fields from the address, so one mechanism covers them without code for each. Only `https` addresses are accepted, in the manager and in the link reader, so a link can never open a script or a plain-HTTP page.

Rejected: posting the effort to the form, which needs each form's field names and its site's consent to cross-origin posts; and one form for every circle, which serves one compiler.

## Code layout

- `apps/cbc-manager`: the circle manager, laid out like the phone apps.
  - `src/db`: migrations, one module per concern, `CbcDb` as the single class the UI uses. `pgliteDb.ts` is the only file that knows about IndexedDB and Vite. Tests give `CbcDb` an in-memory PGlite and read the same SQL files from disk.
  - `src/services`: pure functions and network clients.
  - `src/hooks` and `src/components`: state and UI, one component per tab.
- `packages/birding-core`: the birding features with no Christmas Bird Count in them: the eBird client and its cache, nearby lists and suggestions, live location, the base map, install prompts, and the screens built on them, including the menu bar, Help, and About, so they read the same in every app. Each app passes in its name and its own storage keys, because apps on one origin share `localStorage`. The About text is one exception to the no-CBC rule: it is the author's bio, and the count she compiles is why the apps exist. The Audubon circle search is the other: CBC Scout needs it without the circle manager, so it lives here, and Birdspotter never imports it.
- `apps/cbc-scout`: CBC Scout. It adds count areas, the count circle, and the count session to the core. It also imports the circle manager's area link, outline store client, plain email, effort share placeholders, pasted party reader (so a test checks the manager reads back what Scout shares), circle, and map text code through the `@birdspotter/cbc-manager` package, whose `exports` lists only those files, so the database code cannot be imported by package path.
- `apps/birdspotter`: Birdspotter, for any birder. It uses the core alone, with no region: the lists follow the person, with a search radius from its settings. **Search here** pins the search to the map's center instead, and the lists measure from there, so a birder can plan a trip or look with location off. The eBird key is optional: its own first screen sets iNaturalist sightings on or off and takes an optional key, and with no key `NearbyPanel` shows iNaturalist sightings with the core's key prompt in place of the eBird lists, so a new birder sees sightings before getting a key. The place comes from moving the map rather than a tap, so panning never moves the lists. A place search by name sets the same place; it sends the typed name to OpenStreetMap's Nominatim on submit only, as Nominatim's usage policy asks, through the core's `placeSearch.ts`, which the circle manager's circle search also uses as its fallback. The core panels take the point rows are measured from apart from the live location, so the location state always means the phone, and CBC Scout passes the phone's position. It has no effort tracking, because birders record checklists and effort in eBird. It is a separate app rather than a mode of CBC Scout, so neither carries the other's screens. It is served from the same origin as the others, so the saved eBird key and eBird cache carry over; a separate domain would lose them and need its own DNS and Pages site.

The repo is one npm workspace, so the core changes with its apps in one pull request and needs no release. Lint stops the core from importing an app, stops a phone app from importing the web app's database, and stops Birdspotter from importing anything but the core.

### Module map

Circle manager (`apps/cbc-manager/`):

- `db/migrations/NNN_name.sql`: schema. `db/views.sql`: business rules as views (`v_open_areas`, `v_needs_reminder`, `v_possible_outreach`, `v_current_assignments`, `v_area_party_totals`).
- `src/db/queryable.ts`: `DbClient` (`query`, `exec`, `transaction`) and `Queryable` (`query`, `exec`: a client or a transaction). PGlite satisfies both as is.
- `src/db/cbcDb.ts`: `CbcDb` over a `DbClient`. Queries split by concern into `circles.ts`, `areas.ts`, `roster.ts`, `people.ts` (the compiler's edits to one person), `notes.ts` (notes about one person, with or without a season), `participationAreas.ts` (the areas each person covers in a season), `seasons.ts`, `parties.ts`, `readModels.ts`, `backup.ts`.
- `src/db/personEmails.ts`: the email rules a backup restore and the legacy move share. Every person they copy needs an email (`PeopleWithoutEmailError` otherwise); a person with no primary gets their lowest-id email. The legacy move also marks a person's only current-list email as their Google Group email.
- `src/db/people.ts`: a person keeps at least one email and exactly one primary, so removing the last email or the primary is refused. Primary and Google Group marks move in one transaction, old mark cleared first. An email or eBird username another person in the circle has is refused with that person's name, for a merge. A status change writes `people.roster_status` and a `person_status_history` row together. A Google Group mark the compiler set is `is_group_email_chosen`. After a current-list import, a mark that is not chosen and not on the new list moves, when the person has an email on the new list: to their primary listed email, else their oldest listed one. A listed person with no mark gets the same. Reminders keep the primary email; outreach takes the Google Group email first.
- `mergePeople` in `src/db/people.ts` merges two records of one person in one transaction. A season both have keeps one participation, the one whose RSVP the compiler chose, with both people's areas (leader if either led) and companion links; a link between the two goes. The other person's emails come over as alternates, keeping their Google Group mark only when the kept person has none. The dropped person gives up their eBird username first, since it is unique per circle. The kept person gets a compiler note "Merged from <name>". `services/mergePlan.ts` builds the preview the dialog shows.
- `src/db/notes.ts`: a note with a season is a season note, one without is a person note. `author` says whose words it holds: the counter's own or the compiler's. A note's season must be one of its circle's seasons. Edits and deletes name the person, so a note can change only through the person it belongs to. Roster import writes compiler notes.
- `src/db/personStatusHistory.ts`: `people.roster_status` is the current status; `person_status_history` keeps each status a person has had. Roster import, a backup restore, and the legacy move give each person they add with no history one row from their current status, date unknown.
- `src/db/pgliteDb.ts`: `LocalCbcDb` on IndexedDB. `browserMigrations.ts` bundles the SQL with `import.meta.glob`; `testing/testDb.ts` reads the same files from disk, and with `CBC_TEST_DB=local-server` gives each test a local database server instead of PGlite.
- `src/db/httpDbClient.ts`: `HttpDbClient` over the local database server. `src/db/openCbcDb.ts` picks the client for the saved `DataStore` (`src/services/dataStore.ts`). `src/components/DataStoreSettings.tsx` switches it.
- `src/db/migrations.ts`: runner. Pending migrations, their `schema_version` rows, and `views.sql` run in one transaction. A database newer than the app throws `SchemaTooNewError`.
- `src/db/legacySingleCircle.ts`: moves the pre-multi-circle format into a circle coded `LEGACY`.
- `src/services/`: logic, network clients, browser storage helpers. Circle search (`circleSearch.ts`: the core's Audubon search, then OpenStreetMap places when Audubon has no match), KML/KMZ/GeoJSON parsing, roster import checks, seasons and count dates, the area link (`areaLink.ts`), the plain email rule both apps share (`plainEmail.ts`), share addresses (`shareApp.ts`), Auto-Save (`autoSave.ts`).
- `src/hooks/`: state and actions. `src/components/TabContent.tsx` maps each `Tab` in `src/tabs.ts` to its component. The circle's map is `CircleMap.tsx` and the Circle Scout tab's separate map is `ScoutMap.tsx`, with parts in `components/map/`; roster import is `SpreadsheetImporter.tsx` with parts in `components/import/`.

Local database server (`apps/cbc-local-db/src/`):

- `cli.ts`: the `npx` entry. `binary.ts`: the compiled download's entry, which hands PGlite the files built into it. Both run `command.ts`: flags and env vars for the data folder and ports; prints the address, token, and `psql` string.
- `openPglite.ts`: opens PGlite with `citext`, from node_modules or from files it is handed.
- `server.ts`: claims the data folder (`dataDirLock.ts`, since PGlite lets a second server open it), opens PGlite in `<data folder>/pgdata` with the token beside it, then starts the HTTP API and pglite-socket.
- `sharedDatabase.ts`: the gate, app transactions held open by id, and the view pglite-socket gets. `gate.ts` is the lock.
- `httpApi.ts`: routes, token, CORS, and error replies the client maps to its errors. `wire.ts`: the `Date` tag.

CBC Scout (`apps/cbc-scout/src/`):

- `areaStartup.ts`: reads an area link from the address before React renders, then strips it.
- `areaLinkText.ts`: finds the payload in pasted text or a scanned QR code, and fetches a short link's outline by its code.
- `areaRegion.ts`: the count circle as the pinned query, the closer look just covering a shaped area (its own search plus each hotspot inside), and the area test that puts places in the area first.
- `settledStatus.ts`: the area status, changed only after it holds clear of the edge. A count pauses from the first fix of the run that left its area (`areaPause.ts` picks the prompt), and never resumes on its own, so a drive back through the area is not counted.
- `circleEbird.ts` and `useCircleEbird.ts`: a circle's eBird lists from the CBC data server, for a counter with no key.
- `microhabitats.ts` and `useMicrohabitats.ts`: the Bloomington count's (MNBL) habitat spots from bloomingtoncbc.org, MNBL only. The site and Scout ship apart, so Scout reads only the format version it knows and checks the file whole; a file it cannot load or read leaves the last good copy in Cache Storage (`cbc-microhabitats`), refreshed by ETag each time Scout opens, switches to MNBL from another circle, or turns the spots on; hiding them or leaving the circle aborts a request in flight. Private outreach spots never show. `spotLayers.ts` draws a marker per kind on a canvas; an eBird place over a spot takes the tap. `SpotPopup.tsx` is the tapped spot's short popup, sized for a phone with no inner scroll, and its link opens the spot's row in `HabitatsPanel.tsx`, the Habitats tab. The tab lists the same spots the map shows, sorted by `habitatRows.ts`, with every field the file carries for a spot; it shows on MNBL with the spots setting on, and needs no eBird key.
- `savedAreas.ts` (saved areas and found circles), `areaHandoff.ts` (the cookie that carries the active area to the Home Screen app on iPhone and iPad), `CircleSearchForm.tsx` (the core's Audubon search by text or near the phone, circles only), `countSession.ts`, `scoutSettings.ts`, `offlineMap.ts`, `leaderContact.ts`, `resultsEmail.ts` (the effort email), `countEffortShare.ts` (the circle's share choice, the share sheet when the link names no destination, and the filled form address), `scoutIdentity.ts`.

Birding core (`packages/birding-core/src/`):

- `ebird.ts` and `ebirdCache.ts`: the eBird client and its `localStorage` cache.
- `BirdingMap.tsx`: the base map, with eBird places and their popup (`mapPlaces.ts`, `placeLayers.ts`, `PlacePopup.tsx`).
- Screens: `NearbyPanel`, `SuggestionsPanel`, `SettingsForm` (its `SettingGroup` spaces one setting from the next; an app setting uses it too), `EbirdKeyForm`, `EbirdKeyNeeded` (an app's text on what a key adds, with **Add eBird key**, where eBird data would be), `InstallBanner`, `Help.tsx`, `About.tsx`, `CrashBoundary.tsx`.
- `BirdingBar.tsx` and `screens.ts`: the menu bar and its full screen.
- `LayoutFrames.tsx` and `mapLayout.ts`: the map and the lists split the screen, or either takes it all, by a chevron at the edge between them that points the way the edge moves. The map is hidden, never removed, so it keeps its view and layers. `icons.tsx` holds the shared icons as inline SVG, the chevron among them, so they look the same on every phone and in both apps.
- `DisclosureMarker.tsx`: the chevron before each line that opens a section on tap. A `<details>` with class `birding-disclosure`, or the places toggle by its `aria-expanded`, turns it down while open.
- `installPrompt.ts`, `installOffer.ts`, `installSteps.ts`, `launchInstalledApp.ts`: Chrome's install prompt, when to offer install and whether this tab's storage reaches the installed app, the iPhone and iPad Home Screen steps, and the link that opens the app after an Android install.
- `audubonCircleList.ts`: Audubon's circle list from the CBC data server, kept in Cache Storage (`cbc-circle-list`) and checked with its ETag once it is a year old. A failed check keeps the saved copy. It holds no leader names or emails.
- `audubonCircles.ts`: search over that list by code or name, or within a distance of a point (nearest first), and one circle's details from the CBC data server through `audubonCirclePage.ts`. Circles only, never places.

App icons and launch screens: Android builds its launch screen from the manifest's name, `background_color`, and an icon it picks by size; iOS ignores the manifest and shows an `apple-touch-startup-image` only when its media query names the exact screen, so each app links one picture per iPhone and iPad screen size, portrait and landscape. `scripts/appImages/generate.ts` draws every PNG icon and splash picture from `icon.svg` in headless Chrome, reusing the screenshot script's `cdp.ts`, so no image library joins the dependencies. The maskable icon shrinks the glyph to 80 percent on the icon's own background, inside the circle Android's masks keep. The status bar style is `default`, which keeps the page below the status bar; `black-translucent` would draw the page under white status bar text, which the light look would hide.

Install screenshots: `apps/<app>/public/screenshot-*.png`, listed under `screenshots` in each manifest. `scripts/screenshots/capture.ts` takes them from the built apps in headless Chrome with made-up data from `sampleData.ts`. `site/installScreenshots.test.ts` checks each file against its manifest entry and Chrome's limits, not whether it is current.

## What would change with a server

- Replace the browser client with a Postgres connection. The migrations and views carry over.
- Add auth and per-compiler row ownership, and encrypt volunteer contact data.
- Replace file backup with database backup.

## Known gaps

- Two browser tabs on the same data are not coordinated.
- A JSONB value that is exactly `{"$date": <number>}` comes back from the local server as a `Date`.

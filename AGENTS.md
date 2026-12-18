# Birdspotter

One npm workspace: three browser-only apps, a shared birding core, static site pages, and an optional local database server the circle manager can use instead of in-browser storage. No hosted server. Root `package.json` holds only shared dev tooling. One `vite.config.ts`, `tsconfig.json`, and `eslint.config.js` cover everything. README.md is for users. DESIGN.md has the reasons and the module map.

## Commands

| Command | Does |
| --- | --- |
| `npm run dev` | Circle manager at `localhost:5173/cbc/manager/` |
| `npm run dev:cbc-scout` | CBC Scout at `/cbc/scout/`, port 5173 or next free. A different port is a different origin, so no shared eBird key in dev |
| `npm run dev:birdspotter` | Birdspotter at `/app/`, same port rule |
| `npm run build` | Site pages and all three apps into `dist/` |
| `npm run preview` | Serves `dist/` at `localhost:4173`: `/`, `/app/`, `/cbc/`, `/privacy/`, `/cbc/manager/`, `/cbc/scout/` |
| `npm test` | `node --test` over `packages/*/src`, `apps/*/src`, `site`, `scripts`, `.agents`. `*.integration.test.ts` run real SQL in in-memory PGlite |
| `npm run test:local-db` | The manager's `src/db/*.integration.test.ts` again, each test on its own local database server (`CBC_TEST_DB=local-server`) |
| `npm run cbc-db` | Local database server from source. Flags after `--`: `--data-dir`, `--port`, `--pg-port` |
| `npm run build:local-db-binaries` | The server's one-file downloads into `apps/cbc-local-db/binaries/`. Names after `--` build only those. Needs `bun` at the version in `.bun-version` |
| `npm run typecheck` | TypeScript 7 `tsc -b`, then `tsconfig.tests.json` for tests, `scripts`, and skill scripts in `.agents/skills/*/scripts/` |
| `npm run lint` | ESLint on `packages`, `apps`, `site`, `scripts`, `.agents` |
| `npm run screenshots` | Builds, then retakes install-sheet pictures in headless Chrome (`google-chrome` or `CHROME_PATH`). Needs network |
| `npm run app-images` | Redraws each phone app's PNG icons and iOS splash pictures from `icon.svg` and the manifest's `background_color` in headless Chrome, and rewrites the splash links in its `index.html` |
| `npm run labels` | Creates or updates the PR labels in `.github/labels.json` with `gh` |

## The apps

| App | Path | Served at | Storage |
| --- | --- | --- | --- |
| Circle manager (compiler's web app) | `apps/cbc-manager/` | `cbc/manager/` | PGlite in IndexedDB `idb://cbc-circle-manager-pg19`, or the local database server; the choice in `localStorage` `cbc_manager_data_store`; Auto-Save handle in IndexedDB `cbc-circle-manager-autosave` |
| Local database server (Node, npm `@lizmstanley/cbc-local-db`) | `apps/cbc-local-db/` | `127.0.0.1:5480` HTTP, `:5481` Postgres | PGlite in `<data folder>/pgdata`, token in `<data folder>/token`; data folder `~/cbc-local-db` by default |
| CBC Scout (field counters' phone app) | `apps/cbc-scout/` | `cbc/scout/` | `localStorage`: `cbc_scout_areas`, `cbc_scout_active_area`, `cbc_scout_tracking`, `cbc_scout_settings`, `cbc_scout_session`. iPhone and iPad only: cookie `cbc_scout_area_handoff` |
| Birdspotter (any birder's phone app) | `apps/birdspotter/` | `app/` | `localStorage`: `lgb_settings`, `lgb_tracking`, `lgb_first_run_done` |
| Birding core | `packages/birding-core/src/` | imported as `@birdspotter/birding-core/<file>` | keys passed in by each app |
| Site pages | `site/` | `/`, `cbc/`, `privacy/` | none. Plain HTML, relative links, no script, no manifest |

- Phone apps keep manifest, icons, service worker, and screenshots in `apps/<app>/public/`.
- CBC Scout: identity and keys in `scoutIdentity.ts`. Birdspotter: in `appIdentity.ts`.
- Birdspotter has no region, areas, count session, or effort tracking. The place it searches around, from Search here or a place search, lives in React state only; the eBird cache still holds it in its request addresses.
- CBC Scout habitat spots (`microhabitats.ts`): the Bloomington count's file from bloomingtoncbc.org, fetched only on an MNBL circle or area with the setting on. Scout reads only `MICROHABITAT_FORMAT_VERSION`; a new version on the site needs a reader here first, or Scout keeps its last good copy. Never show a `private_outreach_candidate` spot.
- CBC Scout count session (`countSession.ts`): a format change bumps `SESSION_FORMAT_VERSION` and keeps a reader for the old version, so a count in progress survives an update.

## Agent skills

Skills live in `.agents/skills/<name>/SKILL.md`. Read the skill before doing its task.

- `circle-maps-from-images`: a compiler's scanned or photographed area maps into a GeoJSON file the circle manager imports. Its work folder `area-maps/` is gitignored and holds real circle data; never commit from it. Its test loads the script's output through `parseGeoJsonText`, so a change to area-name parsing in `kmlParser.ts` can fail it.

## Birding core rules

- Nothing in the core names count circles, count areas, count sessions, the CBC radius, or an app. Exceptions: the About text (author bio), and the Audubon circle search (`audubonCircleList.ts`, `audubonCircles.ts`, `audubonCirclePage.ts`, the `Audubon` errors) that CBC Manager and CBC Scout use. It reads the CBC data server (`CBC_DATA_URL`), never `cbc.audubon.org` directly. The OpenStreetMap place search is the core's `placeSearch.ts`: Birdspotter's place search and the manager's `circleSearch.ts` fallback both use it.
- `EbirdHotspot` and `EbirdObservation` come from `@lizmstanley/birding-schema` (a git dependency on a release tag), shared with the QBird QGIS plugin. `isHotspot` and `isObservation` follow its schemas. `sharedSchemaCases.test.ts` in the core and the manager run every case in the package: payloads, the circle builder, and `findAreaAt`. Move to a new tag in both `package.json` files at once; never copy the cases into this repo.
- An app passes in a `BirdingApp` (name, per-app storage keys), a region test, a pinned query, and the search radius around the person when nothing is pinned. eBird fetchers take the radius as a required argument.
- `package.json` exports every file by path (`"./*": "./src/*"`). No index file.
- Help takes app sections as children. `SettingsForm` takes app controls. Privacy page address comes from each app's `BASE_URL`.
- An app may add screens to the menu (`screens.ts`), listed before the core's.
- `CrashBoundary.tsx` wraps every app root in `main.tsx`. It stays inline-styled (the circle manager loads no `birding.css`) and touches no storage.

## Styles

- The circle manager loads no `birding.css`. It shows the core's `EbirdKeyForm` and styles that form's `birding-` classes in its own `styles.css`; a class change in the form edits both.
- Styles live in `birding.css`, classes prefixed `birding-`. Each app sets `--birding-bar-color` and `--birding-tab-mark` (the open tab's underline), and gives its `.birding-tabs` row `tabMarkerStyle` so the underline sits under the open tab.
- In `birding.css`, `scout.css`, and `birdspotter.css`, `font`, `font-size`, and `font-weight` take only the `birding.css` tokens (`--birding-font-size-*`, `--birding-font-weight-*`) or a global keyword such as `inherit`. Padding, margin, and gap use `--birding-space-1` to `-5` or the few exceptions `testing/styleTokens.ts` allows. A style test per file fails on anything else.
- Every `transition` and `animation` sits inside `@media (prefers-reduced-motion: no-preference)` and takes its duration from `--birding-motion-fast`. The style tests fail on motion outside that block; they do not check the duration.
- A color that differs between light and dark is a custom property on `:root`, with its dark value in the one `@media (prefers-color-scheme: dark)` block per file. Hex values left in rules are the same in both looks. No theme choice for the app.
- Map look (`mapLook` in `BirdingSettings`): `light` (default), `dark`, or `system`. `MapFrame` puts it on `.birding-map-frame` as `data-map-look`. `.birding-map-frame` shares the light `:root` palette rule, so the map and what sits on it stay light in every system look. A button an app puts on the map takes the class `birding-on-map`. Never give the MapLibre container a changing `className`; MapLibre adds its own classes there.
- Dark map inverts the canvas, each control, popups, and `birding-on-map` (`filter: invert(1) hue-rotate(180deg)`), not a dark style. `dark` gets the filter outside the dark `@media` block, `system` inside it. CBC Scout's route swatch takes the same filter by its own `data-map-look`.
- A new color needs a WCAG AA pair in `birdingColors.test.ts`, `scoutColors.test.ts`, or `birdspotterColors.test.ts`.

## Import boundaries

- Allowed: CBC Scout imports core and web app. Birdspotter imports core only. Web app imports core. Core imports no app.
- CBC Scout imports web app files by package path, e.g. `@birdspotter/cbc-manager/services/areaLink.ts`. Shared today: `services/areaLink.ts`, `services/cbcCircle.ts`, `services/effortShare.ts`, `services/outlineStore.ts`, `services/pastedParty.ts`, `services/plainEmail.ts`, `components/map/mapLayers.ts`, `components/map/mapText.ts`.
- `apps/cbc-manager/package.json` `exports` lists only those files. A new shared file needs an `exports` entry.
- `eslint.config.js` `no-restricted-imports` enforces:
  - Core: no relative import leaving the package, no other `@birdspotter/` package, no `@electric-sql/pglite` or subpaths.
  - All apps (CBC Scout keeps this block as is): no `@electric-sql/pglite` or subpaths, no path through `src/db`.
  - Birdspotter: its block replaces the apps block. No PGlite, no relative import leaving `apps/birdspotter/`, no `@birdspotter/` package but the core.
  - Circle manager: its block replaces the apps block. May import its own `src/db`. No PGlite outside `src/db/pgliteDb.ts`, `src/db/testing/`, and tests. No relative path into another app, no `@birdspotter/` package but the core. `src/db/testing/testDb.ts` imports the local database server's `server.ts` by relative path, for `test:local-db`.
  - Local database server: its block replaces the apps block. May import PGlite. No relative import leaving its `src/`, no `@birdspotter/` package: it ships to npm alone.
- Lint sees only static imports. It misses `import()` and transitive imports. CBC Scout must never pull in `src/db`, PGlite, or a web app component through a service.
- `areaShare.ts`, `importPreview.ts`, `audubonImport.ts`, `rosterSummary.ts`, `pastedParty.ts` import `src/db` as `import type` only. A runtime import there puts PGlite into CBC Scout's build if Scout ever imports that service.

## Build and deploy

- `npm run build`: TypeScript 7 `tsc -b`, `vite build --mode site`, `vite build` (manager), `--mode cbc-scout`, `--mode birdspotter`.
- Only the site pass empties `dist/`.
- Each app pass has its own `root` (`apps/<app>/`), `base`, and `outDir` (`dist/cbc/manager/`, `dist/cbc/scout/`, `dist/app/`), copies only its own `public/`, and shares no chunks.
- `pages.yml` on push to `main`: test, build with `GITHUB_PAGES=true` (base `/birdspotter/`), deploy `dist/`. Local dev and preview use `/`.
- TypeScript 7 runs every `tsc`: type checking and the local database server's build. It lives in `tools/tsc/`, a separate package with its own lock file outside the workspaces; the root `postinstall` installs it with `npm ci`. Scripts call `tools/tsc/node_modules/typescript/bin/tsc` by path. The root `typescript` stays on 6.0.x only for typescript-eslint, which needs the JavaScript compiler API that TypeScript 7 does not ship. Once typescript-eslint supports TypeScript 7, move `typescript` 7 to the root and delete `tools/tsc/`. Never make TypeScript 7 an npm alias in the root: Dependabot skips aliases.
- TypeScript 7 loads no `@types` package unless named. `tsconfig.json` lists `node` in `types`; a new global types package needs an entry there.
- PGlite stays in `optimizeDeps.exclude` in `vite.config.ts`. Pre-bundling breaks its WASM.
- The local database server is not in `npm run build`. `npm run build -w apps/cbc-local-db` compiles it to `apps/cbc-local-db/dist/` with `tsconfig.build.json`; `prepack` runs it before publish.

## Local database server

- Pins the same `@electric-sql/pglite` as the manager, plus `@electric-sql/pglite-socket` at the version that peers on it. A PGlite bump changes both packages.
- Wire contract with the manager's `src/db/httpDbClient.ts`: the routes in `httpApi.ts`, the error `kind`s, and the `Date` tag in `wire.ts`. A change that breaks an older app raises `API_VERSION` in `httpApi.ts`; a change the app needs raises `MIN_SERVER_API_VERSION` in `httpDbClient.ts`.
- `APP_ORIGINS` in `httpApi.ts` lists the hosted origin (`https://lizstanley.com`, from `HOSTED_SITE_URL` in `shareApp.ts`), `https://lizmstanley.github.io`, and the dev and preview origins. A new address for the manager needs an entry.
- Every app transaction and every socket transaction takes the gate in `sharedDatabase.ts`. Never call PGlite from a route without it.
- The data folder layout (`pgdata/`, `token`, `server.pid`) and the default ports never change: users' folders and saved app settings name them.
- The downloads run `binary.ts` under Bun; the npm package runs `cli.ts` under Node. Both go through `command.ts` and `openPglite.ts`, so they behave the same. `binary.ts` finds PGlite's files by the names in `PGLITE_FILE_NAMES`; the build fails when PGlite renames one.
- Download file names never change: the Help tab and READMEs name them. `local-db-binaries.yml` builds them, smoke-tests each on its OS (`scripts/smoke-local-db-binary.ts`), and attaches them when `release.yml` passes a `cbc-local-db-v*` tag. It also runs on a pull request that touches the server.

## Invariants

- **Base path.**
  - Runtime URLs use `import.meta.env.BASE_URL`. Each app's `BASE_URL` is its own address, not the site's.
  - Hard-coded `/` breaks on Pages.
- **Share links point at the hosted app.** `CBC_SCOUT_URL`, `BIRDSPOTTER_URL`, and the manager address in `shareApp.ts`, and the About links `CBC_SCOUT_SIBLING` (`appIdentity.ts`) and `BIRDSPOTTER_SIBLING` (`scoutIdentity.ts`), are GitHub Pages addresses, even in local dev.
- **Service worker scope.**
  - Each `sw.js` registers with its app's `BASE_URL` as scope. No app sits at the site root or `cbc/`.
  - CBC Scout's worker caches its files network first, and touches only caches prefixed `cbc-scout-`.
  - Activation keeps saved street maps `cbc-scout-map-v1:<area key>`. `offlineMap.ts` writes them, the worker reads them. Both hold the prefix and the vector tile key; change both together.
  - Birdspotter's worker caches its files network first, except `assets/` cache first, and touches only caches prefixed `birdspotter-`.
  - Never remove a fetch handler. Chrome offers install only when one exists.
- **Area link format** (`areaLink.ts`).
  - Payload goes after `#`, so opening a link sends it to no server. The exceptions are the area cookie below and a short link's outline code.
  - Shape change bumps `AREA_LINK_FORMAT_VERSION`. Scout rejects unknown versions with `UnsupportedAreaLinkVersionError`.
  - Saved areas are stored as payloads and decoded on start (`savedAreas.ts`). A bump without a reader for the old version wipes every counter's saved areas. Version 1 to 4 readers stay.
  - Circles found by search sit in the same `cbc_scout_areas` list as `{ circle }` objects, checked by `storedCircleOrNull`. A shape change keeps a reader for the old shape.
  - Short links (version 5): the manager stores the outline alone with `storeOutline` (`outlineStore.ts`, `POST /outlines` on `CBC_DATA_URL`) and the link carries its code `k` in place of `t` and `p`. When storing fails, the manager hands out the full link and says so. Scout fetches the outline once (`GET /outlines/<code>`) and saves the area as a full payload; saved areas and the area cookie never hold a code. Only the outline goes to the server, never a note, leader, or email.
  - `buildAreaLink` simplifies the outline to fit `QR_MAX_BYTES_MEDIUM`, else throws `AreaLinkTooLargeError`. It never cuts the area note (max `AREA_NOTE_MAX_LENGTH`).
  - Carries only leader name, phone, email, the area note (`areas.counter_note`, free text anyone with the link can read), the circle's results email (`saved_circles.results_email`), and its effort share choice (`saved_circles.effort_share`, `effort_form_url`). Nothing else about people. Nothing from Audubon's leader list.
  - Scout shows the note as plain text, never a link. `leaderContact.ts` makes `tel:`/`mailto:` only from a plain phone or email.
  - The results email is always one plain address (`plainEmail.ts`). The encoder throws on any other, the decoder rejects it, and `circleResultsEmail` leaves out one that is not plain. Scout's `resultsEmail.ts` reads it at share time from the saved area the count started in.
  - The effort share choice is email (left out of the link), a form address, or none. A form address is always `https` (`isEffortFormUrl` in `effortShare.ts`): the manager refuses another on save, the encoder throws on one, and the decoder rejects the link.
- **Area cookie** (`areaHandoff.ts`).
  - iOS copies only cookies into a Home Screen app, once, when it is added. An iPhone or iPad browser tab keeps the active area's payload in `cbc_scout_area_handoff`; the installed app saves it and deletes its copy. Android and desktop never write it.
  - The host receives it with page requests. It carries one area payload: no key, setting, or other area. `Path` is CBC Scout's `BASE_URL`.
  - Wording never promises the area comes along.
- **Open button after an Android install** (`launchInstalledApp.ts` in the core). The fallback address is the open page's own, ending in an empty `#`, so a failed launch keeps the page. An `https` intent or a plain link never reaches the app from inside its own scope.
- **Audubon circle leaders** (names and emails from the CBC data server) are display only. They live in component state (`useCircleLeaders.ts`) and never reach the database, backups, area links, `localStorage`, or any cache.
- **Shared effort.** Scout's **Share effort** follows the circle's choice from the area link (`countEffortShare.ts`). A link with no choice shares by email to its results email. With no results email, or a count with no area, it opens the share sheet (`navigator.share`), or copies the text where there is none. Effort never goes to an Audubon leader's email.
  - Web form: an anchor with `target="_blank" rel="noopener noreferrer"`, not `window.open`, so an installed app opens it in the phone's browser.
  - Placeholders (`EFFORT_PLACEHOLDERS` in `effortShare.ts`) are filled braced or percent-encoded, each value through `encodeURIComponent`. A new placeholder edits that list; the manager's form and Help list them.
- **Shared effort text** (Scout `sessionSummary.ts`, manager `pastedParty.ts`).
  - Plain text lines in the count sheet's order. No party code, route, or party ID.
  - The manager's paste card reads those lines back. A label or format change edits both; `sessionSummary.test.ts` round-trips them.
  - A count on a circle with no area writes `Area #: [fill in before sharing]` for the counter to replace by hand.
  - The reader keeps accepting lines older messages carry: `Hours feeder watching`, `Km by`, and a `Party code:` line, which it ignores.
  - Each paste adds a party with a new ID.
- **Storage names never change.** `cbc-circle-manager-autosave`, the `cbc-circle-list` and `cbc-microhabitats` caches, every `cbc_` and `lgb_` key, and the backup and Auto-Save file names. A renamed store starts empty.
- **PGlite version.** `@electric-sql/pglite` is pinned exactly, because `@electric-sql/pglite-socket` peers on one exact version. The store name carries the Postgres major version (`pg19`), because Postgres can't open another major's data folder. A major bump renames the store; data moves by Export Backup before and Restore Backup after. Turn Auto-Save off before the update and back on after the restore, or its first save writes the empty new store over the Auto-Save file. The old store stays until the user clears it.
- **Shared `localStorage`.** All apps share one origin.
  - eBird key is `cbc_ebird_api_key` in every app.
  - eBird cache (`ebirdCache.ts`) uses prefix `cbc_ebird_cache:`. Hotspots keep for the local day, sightings 6 hours max or the caller's max age. With no signal on a caller's hold date (CBC Scout: today, every day), today's copy stands in at any age. On write it drops yesterday's entries once 6 hours old and all older ones, and expired ones except today's on the hold date.
  - iNaturalist results (`inaturalist.ts`) sit in the same cache under a key of the search (place, radius, days back), not the address, whose `d1` date moves at midnight; one saved page of trimmed fields, on the sightings' timing. `cbc_inat_pause_until` holds when a pause iNaturalist asked for with HTTP 429 ends; every tab and app waits it out.
  - Per-app state goes under keys from the app's `BirdingApp`, never shared.
- **Migrations.**
  - Add a new numbered file in `apps/cbc-manager/db/migrations/`. Never edit a shipped one. `parseMigrationFiles` throws on a numbering gap.
  - `views.sql` runs on every start. Every statement must be safe to rerun.
  - Rows are scoped by `circle_code` with composite foreign keys.
- **Database access.** The UI calls only `CbcDb` (`src/db/cbcDb.ts`). `CbcDb`, the query modules, and the migration runner take `DbClient` and `Queryable` (`src/db/queryable.ts`), never PGlite types. Only `pgliteDb.ts` opens PGlite on IndexedDB. `openCbcDb.ts` is the one place that picks the in-browser or local server client; with the server chosen and down, the app reports it and never falls back to the browser copy.
- **Node type stripping.** `npm test` runs `.ts` directly in Node. In any module a test reaches:
  - Relative and core runtime imports need the `.ts` extension.
  - Type-only imports need `import type`.
  - No TypeScript-only runtime syntax (`enum`, constructor parameter properties).
- **SheetJS comes from its CDN.** `xlsx` is a `cdn.sheetjs.com` tarball URL, because SheetJS no longer publishes to npm and the npm copy has open advisories. npm audit and Dependabot do not track it. Update with `npm install --save <url> -w apps/cbc-manager` after checking the SheetJS changelog.
- **Privacy page** (`site/privacy/index.html`).
  - A change to what Birdspotter or CBC Scout sends off the phone or keeps updates, in the same PR: the page, its "Last changed" date, and the core Help's "What stays on the phone".
  - `site/privacyPage.test.ts` catches only literal outside hosts in phone app folders, the core, and the manager's exported files. It misses transitive imports, MapLibre and OpenFreeMap links, and new data sent to a known host. Check those by hand.
- **App icons and splash pictures.** `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png`, and `public/splash/` come from `npm run app-images`; never edit them by hand. Rerun it after a change to `icon.svg` or `background_color`. A new iPhone or iPad screen size goes in `APPLE_SCREENS` (`scripts/appImages/appleSplash.ts`); `site/appImages.test.ts` fails when `index.html` and the pictures disagree with it.
- **Install screenshots.** Retake with `npm run screenshots` when a change visibly alters a screen they show. 1080x1920 PNG, no alpha, `form_factor: "narrow"`. Sample data lives in `scripts/screenshots/sampleData.ts`.
- **No real data in git.** `.gitignore` top block excludes roster spreadsheets and backup JSON. Use made-up people in tests and samples.

## CI

`ci.yml` on every PR:

- `check`: `npm ci`, `npm audit signatures` for the root and `tools/tsc`, `scripts/check-maplibre-pins.ts`, lint, typecheck, build. The pin check fails when the workspaces name different `maplibre-gl` versions.
- `test` and `test-local-db`: `npm test` and `npm run test:local-db`, each its own job, running at the same time as `check`.
- `dependency-review`: fails on an added dependency with a `moderate` or worse advisory, or a license outside its allow-list. A new license needs a reviewed edit to that list. Workspace packages are exempt. A package with no license data passes; check it by hand.
- `workflow-lint`: actionlint and zizmor over `.github/`, also on push to `main`. Fix a finding; an ignore is an inline `# zizmor: ignore[<audit>]` comment with its reason. Dependabot skips `docker://` refs, so the actionlint image digest is updated by hand.
- `size`: builds, then `scripts/bundle-size.ts` measures the gzip JS and CSS each app's `index.html` loads and fails when an app is over its budget in `scripts/bundle-size-budget.json`. Its step summary shows each app's size, budget, and change from the report the latest green `main` run uploaded. Also runs on push to `main` to upload that report. Raising a budget is a reviewed edit to the budget file; set it to the new size plus about 10 percent.
- `ci-ok`: needs every other job and fails when one failed or was cancelled. The `main` ruleset requires `ci-ok` and `title`. Never put a path filter on the `ci.yml` trigger; skip inside a job, so `ci-ok` always reports.

Other workflows:

- `pr-title.yml` requires a Conventional Commits prefix (`feat:`, `fix(scope):`).
- `pages.yml` builds without deploying on a PR that changes it.
- `labels.yml` labels every PR: area from paths (`.github/labeler.yml`), one `type:` label (plus `breaking` for `!`) from the title. It runs on `pull_request` and never checks out PR code. Dependabot and fork PRs get a read-only token there, so the job skips them. Dependabot labels come from `labels:` in `dependabot.yml`; fork PRs go unlabeled.
- The label set is `.github/labels.json`; `npm run labels` creates or updates it in the repo. A label change edits the file, then reruns it.

## Dependabot

- `dependabot.yml` runs weekly with a cooldown. npm groups minor and patch updates as `react`, `maplibre`, `turf`, `lint`, `build`, all `@electric-sql/*` updates as `electric-sql` (pglite-socket depends on pglite, so they move together), and security fixes as `security`; each other npm major version update gets its own PR.
- birding-core repeats its `maplibre-gl` peer as a dev dependency, because Dependabot rewrites a peer only next to a matching dev dependency.
- The website map in the manager's `components/map/websiteMap.ts` loads MapLibre from jsDelivr at the manager's `maplibre-gl` version, read from its `package.json`. Keep that pin exact: a range breaks the jsDelivr URL, and its test fails.
- Actions updates, majors too, come as one `actions` PR.

## Releases

- `release.yml` runs release-please on push to `main` (`release-please-config.json`, `.release-please-manifest.json`). It keeps one open release PR that bumps the root version and writes `CHANGELOG.md` from squash titles on `main`. Merging it tags `v<version>` and publishes the GitHub release.
- The local database server is a second release-please package (`apps/cbc-local-db`, tags `cbc-local-db-v<version>`, its own `CHANGELOG.md`). The root package excludes that folder. When release-please tags a server release, `release.yml`'s `publish-cbc-local-db` job publishes it to npm with trusted publishing (OIDC, no token), on Node 24 for npm 11.
- Latest on GitHub is always the newest `v<semver>` app release. After a server release, `release.yml`'s `app-release-stays-latest` job marks it Latest again, since GitHub gives Latest to the release created last.
- Never edit `CHANGELOG.md` or the version by hand.
- The release PR runs no CI (opened with `GITHUB_TOKEN`), so it merges with the ruleset bypass.
- Needs two repo settings: "Allow GitHub Actions to create and approve pull requests" on, and squash merge title set to the PR title (`squash_merge_commit_title: PR_TITLE`), since `pr-title.yml` checks only the PR title.

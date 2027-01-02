# CBC Circle Manager

CBC Circle Manager is a browser-only tool for Christmas Bird Count (CBC) compilers. It tracks volunteers, area assignments, and results for one or more count circles.

I've been the compiler for the Bloomington, MN count since 2020, and I wrote this app to run it. You can find our count on [Audubon's circle page](https://cbc.audubon.org/en/join/circles/MNBL) and on [our own website](https://www.bloomingtoncbc.org/).

The roster lives in a PostgreSQL database that runs inside your browser ([PGlite](https://pglite.dev)) and is saved to IndexedDB. There's no server. Your roster never leaves your computer unless you export it. If you'd rather keep it in a folder on your computer, see [Keep your data in a folder](#keep-your-data-in-a-folder).

> **For engineers:** This monorepo holds three apps (`CBC Circle Manager`, `CBC Scout`, `Birdspotter`), a shared TypeScript core, and an optional local database server (`@lizmstanley/cbc-local-db`) packaged as single-file binaries. See [DESIGN.md](DESIGN.md) for the architecture, PostgreSQL schema and migration design, transaction gating, and trade-offs.

## What it looks like

This is the Bloomington, MN circle. I drew the 26 count areas in Google My Maps and imported them as a KML file. The hotspots and recent sightings came from eBird with my own API key.

The top of the page shows the circle's count date and compiler, how many areas are counted, how many people are counting, which areas still need a field counter, and, from count day on, which areas haven't sent in results. **Feedback** and **Share** are in the top right:

![The top of the page for the Bloomington, MN circle: count date, compiler, and cards for 24 counted areas, 38 active counters, 4 open areas, and awaiting results.](docs/screenshots/overview.jpg)

Hover over an area to see how many people are assigned to it, and click it to open that area:

![The Bloomington, MN circle with 26 imported count areas, eBird hotspots, and recent sightings. Hovering over Area 12 shows 3 participants assigned.](docs/screenshots/map-area-hover.jpg)

Hover over a hotspot to see its all-time species count and latest checklist date:

![A hotspot tooltip for Normandale Community College campus, showing 131 all-time species.](docs/screenshots/map-hotspot.jpg)

Hover over a recent sighting to see the species, count, place, and date, with a link to the checklist:

![A recent sighting tooltip for a Red-breasted Nuthatch, with a link to the eBird checklist.](docs/screenshots/map-sighting.jpg)

## Before you start

- **Quick start.** The **Help & API Keys** tab opens with five steps for a new compiler: add your circle, add notes for counters, send counters their links, show QR codes in person, and put a map on your website. Hover over a sharing button to see what it does.
- **It's bring your own key (BYOK).** The map's eBird hotspots and recent eBird sightings need your own eBird API key. Everything else works without one, including iNaturalist sightings on the map and scouting a new location. See [Set up your eBird key](#set-up-your-ebird-key).
- **It doesn't draw areas.** The app shows the 15-mile circle, but it can't draw your count areas (sectors) on it. If your count entered its area outlines on its Audubon circle page, adding the circle from Audubon's circle list brings them in by name. Otherwise make them somewhere else and import them as a KML, KMZ, or GeoJSON file. Google My Maps works: draw each area as a shape, name it with its area code (for example `12 - Richfield`), and export the map to KML.
- **Areas only on paper?** If your area maps are scans or photos, with each boundary drawn on a street map and its roads written in the margin, a coding agent such as Claude Code or Codex can turn them into an import file. Clone this repo, put the images in an `area-maps/` folder at its root (git ignores it), and ask the agent to use the [`circle-maps-from-images`](.agents/skills/circle-maps-from-images/SKILL.md) skill. It builds each outline from OpenStreetMap roads and rivers, checks that the areas cover the 15-mile circle without overlaps, and asks you to confirm each area.

## Features

- **My Circles:** keep several circles, each with its own areas, count years, roster, notes, and map boundaries. Add a circle by Audubon code or place search, by importing a KML, KMZ, or GeoJSON file, or by entering coordinates.
- **Audubon circle details:** adding an Audubon circle, or clicking **Refresh from Audubon**, pulls the count date, the circle center, and the Audubon page link; adding one also brings in its area outlines for `https://cbc.audubon.org/en/join/circles/<CODE>`. The circle's leaders show live in the circle bar and are never saved.
- **Roster and assignments:** reassign counters between areas, give a counter more than one area in a season, mark who leads each area, see open areas (areas with no confirmed field counter), and track which areas have sent in results.
- **Edit a person:** click a person's name to open them. **Edit Details** changes their name, phone, eBird username, and whether they drive or walk. **Change Status** sets their roster status with a reason and, if you know it, the date; the person keeps a status history. Under **Emails**, add or remove an email, mark one primary, and mark the one they use on your Google Group. **Keep for Google Group** holds a mark a list import set, so later imports leave it. A person always keeps at least one email and one primary. An email or eBird username another person in the circle already has is refused with that person's name.
- **Merge two records of one person:** when a counter shows up twice, for example after an import with a new email, open one and click **Merge With Another Person**. Pick the other record and which one to keep. The app lists what will happen before you click **Merge**. The kept record gets every email, season, area, note, and status history entry from both; the other record is deleted. The kept primary email stays primary. For a season both records have, you pick whose RSVP and season details stay; the areas and companions from both are kept. If both have different eBird usernames, you pick one. The kept person gets a note saying "Merged from" the other name.
- **A person's season:** a person with a record in the current season shows **This Season** in their window. **Edit Season Details** sets whether they're free all day or part of the day, with optional from and until times (owling before dawn is a part of the day), whether they drive or walk this season (blank uses their usual choice), and the people from this season's list they count with. A companion link shows on both people. The Assignments tab and each area's page show the three under the person's name, and the roster export has them as columns. Moving or adding a person's area offers to do the same for their linked companions: one in the area the person left moves with them, one with no area gets the new area, and one placed in another area is listed and stays. **Not Now** leaves the companions where they are. A new season starts with none of the three; past seasons keep theirs.
- **Notes about a person:** in a person's window, **Notes** holds notes about the person, and the **Seasons** table's Notes column holds notes for one season. Each splits the counter's own words ("bad knee, short walks only") from the compiler's notes, shows each note's category, and lists pinned notes first. **Add Note** picks a season or none, whose words it is, a category, and whether it is pinned. **Edit** changes or deletes a note; **Pin** and **Unpin** move it to the top. Notes from a roster import are the compiler's, for the season of the import. Importing a file again adds back any of its notes you deleted, or whose text, season, or author you changed.
- **Reminders and outreach:** a list of people on your current list who haven't answered yet this season, with a Copy BCC button. Until you mark a current list, it shows every active person who hasn't answered. Possible Outreach lists people on the Audubon list who aren't on your current list, and people on your current list who also have another email that may be old. Outreach writes to a person's Google Group email when they have one. Tick **This file is my current list** when you import your mailing list. Outreach shows only active and inactive people.
- **Map:** the circle's fixed 15-mile-diameter outline and center pin on an OpenFreeMap street map built from OpenStreetMap data. There is no satellite view, because Esri's World Imagery terms require Esri software or an ArcGIS subscription. Imported area outlines highlight when you hover over them, and clicking one opens that area. Named points in an imported KML or KMZ file, such as feeders, show as labeled markers; a point at the circle center is skipped, since the center pin is already there. **Export KML** downloads the layers turned on in the legend (the circle and its center, the area outlines and places, and the eBird hotspots, notable sightings, and recent sightings you loaded) as a KML file for Google Earth or Google My Maps. **Export GPX** and **Export GeoJSON** download the circle, its center, and the area outlines and places, without the eBird data. GPX is for onX Hunt, whose phone app and Web Map both import it (up to 4 MB), and for GPS units. GPX has no filled shapes, so the circle and areas are tracks (lines), and the center and places are waypoints. GeoJSON is for mapping software such as QGIS, and this app can import its area outlines again. **Map for Your Website** copies or downloads the circle and its area outlines as one HTML map to paste into a site builder's HTML block or show in an iframe. Under the map, a line says it was made with CBC Circle Manager, with a link to the app. With eBird data loaded on the map, it also shows those hotspots and recent and notable sightings as of when they were loaded, credited to eBird.org; make it again for newer sightings.
- **Parties:** an area's page lists its parties for the current season by start time, one per phone or paper report, with each party's date, start and stop times, participants, hours by vehicle, by foot, and feeder watching, and miles by vehicle and by foot. **Add Party** enters one, and each can be edited or removed. **Add Party From CBC Scout**, on the Awaiting Results page that the Awaiting Results card opens, reads a party from the text lines of the message CBC Scout shares: paste the whole message, check what it read, and save. It reads the area number, the date with start and stop times, participants, parties, hours by vehicle, by foot, and feeder watching when the line is there, and miles or km by vehicle and by foot, turning km into miles. The preview names the circle and area the message was sent for. The party goes into the season whose count window holds its date and into the area the message names. When the message names no area, or one the circle doesn't have, you choose the area; when the date is in no count window the circle has, you choose the season. Each paste adds a party; if a party sent its effort twice, remove the older copy. A message missing a needed line, with a number the party form would refuse, or with two different values for one line is refused with an error naming the line, and nothing is saved. A message from an older CBC Scout reads the same way; its party code line is ignored. The page shows the area's parties, participants, hours, and miles summed over them, the way the count sheet asks. Adding a party does not mark the area's results received. Backups keep the parties.
- **Share an area:** on an area's page, **Share Area** makes a link and a QR code that open the area in CBC Scout. They carry the circle, the area outline (or a short code for it), the name, phone, and email of the area's leaders, the area's **Note for counters**, and how counters send their effort (see **Start count** under [CBC Scout](#cbc-scout)), and nothing else about people. Write the note on the area's page, up to 300 characters: where to meet, which feeders counters may visit, gate codes, places to skip. Anyone with the link can read the note. The data sits after the `#` in the link, so opening the link sends it to no server. To keep the link short, the web app stores the outline alone on the CBC data server and the link carries a short code for it; CBC Scout reads the outline by that code once and keeps the area on the phone. When the outline cannot be stored, the web app makes the full-length link, which carries the whole outline, and says so. On iPhone and iPad, CBC Scout then keeps the area in a cookie that GitHub, the site's host, receives; see [What stays on the phone](#what-stays-on-the-phone). See [CBC Scout](#cbc-scout).
- **eBird scouting:** hotspots, notable sightings, and recent sightings inside the circle, using your eBird API key. Notable sightings are the reports eBird marks as rare or out of season for the region. They have their own red map markers, legend switch, and list, with each species' newest report; a notable species leaves the recent list. Notable sightings include reports still waiting for review; one an eBird reviewer has confirmed is marked **Notable, confirmed**, as in CBC Scout. Each hotspot and sighting is listed with the count area it falls in. The web app saves results in your browser. It fetches hotspots from eBird at most once a day and sightings at most every 6 hours for the same circle and day range. CBC Scout checks for new sightings more often. See [Settings](#settings). The **Circle Scout** tab does the same for any other place, on its own map: click the map to place a 15-mile circle, or search for a circle, town, or coordinates, then load its hotspots and sightings. The sightings are recent eBird reports, there to help counters know what to look for on count day. They are not count records: only what a count's own parties find counts.
- **CBC Scout:** a phone app for your field counters. It shows a counter their area, where they are, and what's been seen nearby, and records the party's hours and distance. See [CBC Scout](#cbc-scout).
- **Birdspotter:** a phone app for any birder, with no count to set up. It shows recent sightings and eBird hotspots around you. See [Birdspotter](#birdspotter).
- **Import and export:** import a participant spreadsheet (`.xlsx` or `.csv`) and match its columns, or import the participant list you export from your Audubon circle page, which needs no setup. You can also export the roster to Excel or CSV, and export or restore a full JSON backup. In the CSV, text that starts with `=`, `+`, `-`, or `@` gets a leading `'`, so a spreadsheet reads it as text rather than running it as a formula.

## Set up your eBird key

In the web app, you set the key once, on the **Help & API Keys** tab. It isn't on the map page, and it isn't per circle: one key works for every circle and for scouting. CBC Scout and Birdspotter ask for the key on their own screens. See [Add an eBird key](#add-an-ebird-key).

1. In the app, open the **Help & API Keys** tab.
2. Click **Get your free eBird key**. It opens eBird's key page at [ebird.org/api/keygen](https://ebird.org/api/keygen). Sign in there, even if you are signed in to the eBird app, or create a free eBird account. The form is already filled in for you. All you have to do is press **Submit Request**, which accepts eBird's [Terms of Use](https://www.birds.cornell.edu/home/ebird-api-terms-of-use/), and copy the key eBird shows. If the form is blank after you sign in, click the button again.
3. Back in the app, click **Paste key**, or paste the key into the box and click **Save key**. The app checks the key with eBird before saving it. A key eBird turns down stays in the box with a message. If eBird can't answer, the app saves the key and says it could not check it yet.
4. Go to **Map**, pick how many days back you want, and click **Load Hotspots & Sightings**.

With no key saved, **Load Hotspots & Sightings** loads iNaturalist sightings only and says that a key adds hotspots and eBird sightings. Hover over the button to see what it loads. The key is saved only in this browser's `localStorage` and is sent only to eBird. To forget it, click **Remove Key** on the same tab. The hosted copy and a copy you run yourself each need the key saved once, because each address has its own browser storage.

The web app saves each eBird result in this browser: hotspots for the rest of the day, sightings for up to 6 hours. Asking again for the same circle center and day range shows the saved copy instead of calling eBird. A new day, sightings older than 6 hours, a moved pin, or a different day range fetches fresh data.

## CBC Scout

CBC Scout is a phone app for your field counters. It's at https://lizstanley.com/birdspotter/cbc/scout/. It shows a counter their area on a map, where they are, and what's been seen nearby, and it records the party's hours and distance, or takes them typed in by a counter who already tracks the route in eBird. There's no account to make.

CBC Scout does not record birds. Counters report species and numbers the way their compiler asks, such as an eBird checklist shared with the compiler or a paper count sheet. CBC Scout sends only the party's effort: hours, distance, and participants.

### Install it

Open the address on the phone.

- **iPhone and iPad:** tap **Share**, then **Add to Home Screen**, and leave **Open as Web App** on. In Safari, if Share is not on the toolbar, tap **•••** by the address bar, then **Share**. If Add to Home Screen is not in the list, tap **View More**. Chrome and other browsers have Share by the address bar or in their menu. Then close the tab and open CBC Scout from the Home Screen. CBC Scout shows these steps under **How to install** at the top of the page.
- **Android:** in Chrome, tap **Install** on the bar at the top of CBC Scout. The bar shows once Chrome offers to install it. After the install, the bar shows **Open**. If it does nothing, open CBC Scout from the home screen.

It also works in a plain browser tab. On iPhone and iPad, the home screen app keeps its own storage, apart from the browser. Enter the eBird key and settings again. The area active in the browser tab when you add the app should come along. If it is not there, load it in the installed app with **Paste link** or **Scan QR code**. An area loaded in the browser later does not reach the installed app. On Android, the installed app shares Chrome's storage, so an area loaded in Chrome is there too.

### Add an eBird key

CBC Scout shows the area, the map, notes, and the count session without an eBird key. Live sightings and hotspots need one. Without a key, the **Sightings** and **Hotspots** tabs usually show **Add eBird key**. The key screen lists the steps. **Get your free eBird key** opens eBird's website: sign in there, even if you already use the eBird app, or create a free eBird account. eBird's form is already filled in, so press **Submit Request** and copy the key eBird shows. Back in the app, tap **Paste key**, or paste the key into the box and tap **Save key**. The app checks the key with eBird before saving it. A key eBird turns down stays on the screen with a message. If eBird can't answer, such as with no signal, the app saves the key and says it could not check it yet.

To change the key later, open the menu at the top and tap **eBird key**. If eBird rejects the key, or the key has a character an eBird key can't have, such as a curly quote, the lists show a **Fix eBird key** button that opens the same screen. The key forms refuse to save such a key.

The menu also has **Help**, how CBC Scout works in plain words, **About**, who made it and why and where its data comes from, and **Feedback**, which opens [GitHub Discussions](https://github.com/lizmstanley/birdspotter/discussions) in a new tab for questions, ideas, and problems. Discussions are public, so don't post anyone's name, phone number, or email.

The web app, CBC Scout, and Birdspotter share one saved key, but only in the same browser on the same device. A counter's phone needs the key entered once.

### Send counters their area

In the web app, open an area and click **Share Area**. It makes a link and a QR code. Send the link with **Share Link** or **Copy Link**, or show the QR code on your screen for counters in person. To post a link or code in public, such as on your count's web page, tick **Leave out phone numbers**: the link then carries the leaders' names and emails only.

To send every area at once, open **All Areas** and use **Area Links for CBC Scout**. **Show QR codes** shows one area's name and QR code at a time, large enough for a counter to scan from your screen, with **Previous** and **Next** to move between areas. **Download CSV** saves a file with each area's code, name, and link. Each link is the one **Share Area** makes. **Leave out phone numbers** applies to every area and starts ticked, since links often get posted or passed around. An area with no link, such as one with no saved outline or a note over 300 characters, is listed with the reason, and the rest still go out.

The link carries the area's **Note for counters**, which you write and save on the area's page. CBC Scout shows it under the area's name and leader. Anyone with the link can read the note, so put in it only what you would text to the whole party. A long note makes a dense QR code; when it may be hard to scan, Share Area says so, and the link itself works the same.

The counter loads the area in CBC Scout one of three ways:

- Open the link. CBC Scout opens with the area on the map.
- Open **Your areas** from the menu, tap **Paste link**, paste the link, and tap **Load**. **Paste from clipboard** does both in one tap, where the phone allows it.
- Open **Your areas** from the menu, tap **Scan QR code**, and point the camera at the QR code.

With no area loaded, CBC Scout opens on **Your areas**. A good load or a pick returns to the map.

CBC Scout keeps every area it loads, with one active at a time. **Your areas** lists each one with its name, leaders, and the compiler's note, the active area first. **Make active** switches to another area. **Remove area** takes that area off the phone.

A counter with no link, or whose compiler doesn't use the web app, taps **Find circle** on **Your areas** and searches Audubon's list of count circles by circle code or name, or taps **Circles near me** to list the circles within 50 miles (80 km) of the phone, nearest first. Circles near me needs location on; with it off, CBC Scout says so and search by code or name still works. The first search downloads the circle list, which needs a signal. The phone keeps the list and checks for a new one once a year at most, so later searches work with no signal. Tapping a circle keeps it on the phone in the same list, with the count date when Audubon lists it and a link to the circle's Audubon page. The circle's leaders, with their emails, are read from Audubon each time the circle is shown and never kept on the phone. With a found circle active, the map shows the circle, and **Sightings** and **Hotspots** cover the whole circle from its center. A found circle has no notes, edge cue, automatic pause, or saved street map. A count started on it records the circle and no area. Loading an area link for the same circle replaces the found circle with the area. **Remove circle** takes it off the phone.

### What it shows

- **Map:** the 15-mile circle, the area's outline, and a dot for each place the lists show: green for a hotspot, blue for a place with sightings, purple for an iNaturalist sighting, and a larger amber dot with a dark ring for a place with a notable sighting. Close places join into one gray dot, amber when it holds a notable place, until you zoom in, and tapping it zooms in. Tapping a place shows its name, the notable species there, how many other species were reported, its distance and direction once location is on, and a directions button (an arrow). The dots show as soon as the lists have data, with location on or off. Tap the location button on the map to show where you are. It is the top button on the right and shows unless location is working and you hid it in [Settings](#settings); when the map is short, the zoom buttons hide, then the compass, so pinch to zoom. Tapping it again brings the map back to you and never turns location off. While it's on, the line above the map says whether you're in your area, outside your area, or outside the circle, and the phone buzzes or beeps when that changes: once walking in toward the area, twice walking out of it or out of the circle. Both wait until you're clearly past the edge, so GPS wobble while you stand on it or walk along it changes nothing. An iPhone beeps instead of buzzing, and not with its ringer on silent. The cue needs CBC Scout open with the screen on, which a running count keeps on, and starts after your first tap once CBC Scout opens or the screen comes back on. Location is on again the next time you open CBC Scout. To turn location off, block it for CBC Scout in the phone's settings.
- **Sightings:** notable sightings, then recent sightings. The lists show as soon as their data loads, with location on or off. With location on, they are nearest first, with each place's distance and direction; with it off, newest first, with no distance. Pick how many days back: 1, 3, 7, 14, or 30; CBC Scout keeps that choice until you change it. With an area loaded, they list only places in your area; with a route line instead of a shape, they cover the whole circle, places in it first. With a found circle active, they cover the whole circle. With no area or circle active, they cover 7.5 miles (12 km) around you. Each sighting says how long ago it was reported, such as **40 minutes ago** or **yesterday**, and links to its eBird checklist. Notable sightings include reports still waiting for review; one an eBird reviewer has confirmed is marked **Notable, confirmed**. To find one bird, type part of its name in the **Species** field, such as "hawk" or "coopers", and pick it from the suggestions, which hold only species in the lists; both lists then show only that species until you tap the X in the field. Case, spaces, and punctuation don't matter. Tap **Refresh sightings** to ask eBird for the latest sightings now instead of waiting for the next check; hotspots don't refresh. Each row shows the species' latest report. With an area shape loaded, a report in your area usually stays even when the species was reported later elsewhere in the circle. A newer report just outside your area can still hide one from a place that is not a hotspot, or from a hotspot eBird did not answer for. Tap a row's species name to open its eBird checklist. Tap the place and time under the name to see each place it was reported in those days, nearest first (newest first with location off), with the latest report there, its checklist link, distance once location is on, and directions button. With an area loaded, only places in your area show; with a route, places in the circle come first. For a notable species the places come from the notable reports already loaded. For any other species CBC Scout asks eBird when you open it, so it needs a signal unless you opened that species in the last 6 hours. These sightings are recent eBird and iNaturalist reports, there to help counters know what to look for on count day. They are not count records: only what a count's own parties find counts.
- **iNaturalist sightings:** after the eBird lists, **Sightings** lists recent research-grade bird observations from [iNaturalist](https://www.inaturalist.org) over the same search, days back, and area, one row per species with its latest observation. They need no eBird key: with none saved, **Sightings** still lists them and the map shows them as purple dots. Each row names the observer's iNaturalist login and the observation's license, and its species name opens the observation on iNaturalist. Observations with a hidden or rough location, or named only to a genus, are left out, and no photos show. The **Species** field and **Sort** work on them too; a species both iNaturalist and eBird list, matched by scientific name, is one choice. One search returns at most 200 observations, and the list says so when there were more. They refresh with the eBird sightings, keep the same way with no signal, and wait when iNaturalist asks apps to slow down. Set **iNaturalist sightings** to Hide in [Settings](#settings) to hide them and stop the requests.
- **Hotspots:** **Hotspots to visit**, the hotspots in your area (or every hotspot, with no area loaded) ranked by the species reported there in the days picked on Sightings. Tap a hotspot's species count to see which species, each linked to its eBird checklist, with notable ones marked. The magnifying glass narrows the list to the hotspots whose name, or a species in their species list, holds what you type, such as "lake" or "nuth".
- **Directions:** with location on, every place shows its distance from you and its direction once it's more than a tenth of a mile (160 meters) away. Every place has a directions button (an arrow). It opens Apple Maps on iPhone and iPad, and Google Maps everywhere else.
- **Notes:** the tab under the map shows the active area's name, its leaders, and the compiler's note for the area as plain text.
- **Map and list arrows:** the map and the lists share the screen. The down arrow at the bottom of the map gives the map the whole screen; the up arrow there then brings the lists back. The up arrow beside the tabs gives the lists the whole screen; the down arrow there then brings the map back. Each arrow points the way the line between the map and the lists moves. The line above the map and the count session stay in both. The map keeps its place and zoom. Each open starts with the screen shared.
- **Your areas:** in the menu, every saved area with its name and leaders, with their phone and email as tap-to-call and tap-to-email links, and the compiler's note, and every found circle with its count date and its leaders as Audubon lists them now.
- **Effort tracking (experimental):** the count bar below, with **Start count** and **Type in effort**, is experimental. The first time the map shows, a notice says so and asks counters to use it and also keep a backup, such as an eBird checklist with tracking on or notes on paper; **Use effort tracking** keeps it, **Turn it off** hides it. **Effort tracking** in [Settings](#settings) turns it on or off later. It is on by default. Off hides the count bar and its details and the route, and pauses a running count, which shows again when turned back on.
- **Start count:** a counter taps **Start count** in CBC Scout, and while it stays open on screen it keeps the screen on, draws the route, and sorts each stretch by speed into travel by vehicle or by foot. While it runs, one bar under the map shows the time, the distance, and the current mode, with **Pause**, **Stop**, and an arrow at its right end that opens the details. Tapping the mode (**By foot** or **By vehicle**) switches it from then on, over the speed, until switched again. **Pause** stops hours and distance until **Resume**: moving while paused adds no distance and draws no line, and the screen can lock. When the counter leaves the area the count started in, or the circle for a route line, CBC Scout pauses the count on its own, counting nothing from the first fix clearly past the edge, and a warning covers the screen with **Keep paused** and **Stop count**. It also pauses when the counter is outside as CBC Scout reopens or location comes back on, unless the counter started the count outside (with location already known) or resumed outside, until they come back in. Back in the area, it asks whether to resume; it never resumes on its own. **Resume** while still outside asks first, then counts outside until the counter comes back in, pauses, or stops. With no area or another area active, nothing pauses. The arrow opens the number of participants in the party, with **−** and **+** buttons, and the route stretches, where the counter can change any stretch's mode. Time in other apps counts toward hours. A break in recording, such as switching apps, shows as a dashed straight line whose distance counts toward the total. After **Stop**, the count effort shows as one bar, folded until opened. Its arrow opens the effort, where **Share effort** sends it the way the compiler chose under **How counters send their effort** in the web app's **Edit Circle Info**, carried in the area link. By **Email**, the default, **Share effort** opens a new email to the circle's results email, set in the web app's **Edit Circle Info** (empty means the link carries none), when the area link carries one. With no results email in the link, or a count with no area link, **Share effort** opens the phone's share sheet with the same text, so the counter picks mail, a text message, or any app; where the phone has no share sheet, it copies the text and says so. A count on a circle found by search has no area link, and its text reads **Area #: [fill in before sharing]** for the counter to fill in before sending. It sends the party's line of the count sheet as text: area number, participants, one party, hours by vehicle and by foot, and distance by vehicle and by foot. CBC Scout records no feeder watching. Each distance line names its unit, as in **Miles by vehicle** or **Km by vehicle**, so the compiler knows which unit to pick on Audubon's form. The compiler pastes the message under **Add Party From CBC Scout** in the web app, which adds up the parties for each area. With **Web form or site**, the compiler pastes an `https://` address, and **Share effort** opens it in the phone's browser. Placeholders in the address are replaced with the count's URL-encoded values first: `{area}`, `{date}` (`2026-12-19`), `{start}` and `{end}` (24-hour, `07:30`), `{hours}`, `{miles}`, `{participants}`, `{foot_hours}`, `{foot_miles}`, `{car_hours}`, and `{car_miles}`, with distances always in miles. Make one with Google Forms' **Get pre-filled link** by typing a placeholder in each field; Microsoft Forms, JotForm, Survey123, or any site that reads its fields from the address work the same way. The web app lists the placeholders beside the field, accepts only `https://` addresses, and warns on a `{token}` it doesn't know. An address with no placeholders just opens. With **Don't share**, there is no **Share effort** button. A count on a circle found by search always shares through the share sheet. Recording pauses while location is off. The route never leaves the phone.
- **Type in effort:** next to **Start count**, for a counter who already tracks the route in eBird and wants to save battery. The counter enters the date, start and stop times, participants, and hours and distance by vehicle and by foot, in the unit from Settings, taken from their eBird checklists and split between vehicle and foot by hand. CBC Scout records nothing and does not hold the screen on. **Save** shows the effort the way a stopped count shows it, with the same **Share effort** button and the same text, so the compiler pastes it under **Add Party From CBC Scout** the same way. It stays on the phone until **Remove** or **New count**. Only the participants can change after saving; to fix hours or distance, the counter removes it and types it again.
- **If CBC Scout hits a problem:** it shows a short message with a **Reload** button. A count that was running is still running after the reload, with its hours, distance, and route. The time on the message screen shows as a break in the route.

### Settings

Open the menu and tap **Settings**. **Check eBird for new sightings** sets how often the Sightings and Hotspots lists check eBird: every 15 minutes, every half hour, every hour, or every 2 hours. The default is every half hour. Checking less often uses less data and battery. Hotspots change rarely, so they don't follow this setting. CBC Scout uses a copy it saved in the last 6 hours, and fetches them again only for a new search place or key, after a failed fetch, or once the copy is 6 hours old. **Show distances in** picks miles or kilometers for every distance CBC Scout shows, the shared effort included. Until you change any setting or close the effort tracking notice, it follows the phone's region: miles in the US, kilometers everywhere else. **Map look** picks a light map, a dark map, or one that matches the phone. See [Dark look](#dark-look). **Effort tracking (experimental)** turns the count bar on or off. **iNaturalist sightings** shows or hides the iNaturalist list and dots; it is Show by default, and Hide stops CBC Scout from asking iNaturalist. **Check eBird for new sightings** sets how often iNaturalist is checked too.

**When you cross your area's edge** turns the buzz or beep on or off. It's on until you turn it off.

**Your route on the map** and **Your location on the map** show or hide each one, to save battery. Both show until you hide them. With the route hidden, the map draws no route lines; pick **Show** and the whole route comes back. With location hidden, the dot and its accuracy circle go away, the map stops moving to follow you, and the location button shows only while location is off or lost, so you can still turn it on. Either way, the count records its hours and distance, the line above the map says where you are, and the edge buzz or beep works as before. The location dot does not pulse in CBC Scout.

### Dark look

CBC Scout follows the phone's light or dark setting. Set to dark, the menu bar and every screen turn dark. A phone that switches at sunset switches CBC Scout too, while it's open. The screen that shows while the app opens stays light.

The map has its own setting, **Map look** in Settings: **Light**, **Dark**, or **Match phone**. The default is Light, so the map stays light on a dark phone. Dark turns the map dark, with its zoom and location buttons and the place popups, and its streets and labels keep the contrast they have in light. Match phone turns the map dark while the phone is set to dark. The area, circle, route, and location dot stay on the map in every look, and each stretch's color swatch under **Route stretches** matches its line. A street map saved for no signal works in every look. A change shows at once.

### With no signal

CBC Scout saves its own files on the phone, so it opens with no signal once it has opened with a signal since its last update. Open it online once before heading into the area. With no signal it shows the active area, your location, and the count session, which starts, runs, and stops as usual. The street map is blank with no signal unless you saved it: with a signal, open **Your areas** and tap **Save street map** on the active area. CBC Scout downloads the streets, water, and labels over a rectangle around the area's outline at every zoom, shows its progress, and says when it is done or why it stopped. The area's card then shows the date and size of the saved map, and **Remove street map** takes it off. **Remove area** removes its map too. A saved map stays until you remove it. Each download is within OpenFreeMap's offline limits: at most 3,000 tiles and 50 MB, 4 requests at a time. Well beyond the area the map stays blank with no signal. If your compiler sends the area again with an outline that reaches past that rectangle, its saved map is removed; save it again. On a weak signal that doesn't answer, it opens from the saved copy within about 4 seconds, which may be the previous release; the next open with a signal loads the newest one. If the signal drops, the lists keep the eBird data they last loaded, and say when it was fetched and that there is no signal. Closing and reopening the app with no signal shows the same data for the active area. Data loaded today stays until a signal returns or the day ends, whichever comes first. Data from the day before leaves the screen once it is 6 hours old. With no active area, a reopened app usually finds nothing saved, because the search follows your location.

### What stays on the phone

CBC Scout has no database and no server. It keeps these in the phone's browser storage:

- the eBird key
- the saved areas
- on iPhone and iPad in a browser tab, the active area again in a cookie, for up to 7 days, so it can come along when you add CBC Scout to the Home Screen. The installed app deletes its copy once it has saved the area.
- the Settings choices and the days back picked on Sightings
- whether location tracking is on
- the count session and its route, or the effort typed in
- the saved street maps
- its own files, so it opens with no signal
- copies of recent eBird and iNaturalist results

It sends:

- the key, the place to search, and the days back to eBird. The place is the circle's center when an area is loaded, or your location when none is. With an area shape loaded, it also sends the area's middle with a distance that covers it, and the eBird ID of each hotspot in the area with a report in the days back.
- the place to search and the days back to iNaturalist, unless its sightings are hidden, even with no eBird key. The place is the same one sent to eBird.
- map views to OpenFreeMap, for the map tiles, and the area's map tiles when you tap **Save street map**.
- on iPhone and iPad, that cookie to GitHub Pages with each request for CBC Scout's files. It holds the area link's data, with any leader's name, phone, or email in it.
- nothing about you to the CBC data server, which sends Audubon's list of count circles for **Find circle**. Searching it and **Circles near me** run on the phone.
- a short area link's outline code to the CBC data server, once, when the link is opened, to read the area's outline. The leaders, note, and emails stay in the link.

GitHub Pages, which hosts the site, sends CBC Scout's files. eBird, iNaturalist, OpenFreeMap, the CBC data server, and GitHub each see the phone's IP address. Nothing goes to any other server. The area data sits after the `#` in the link, so opening the link sends it to no server but the outline code above, and CBC Scout removes it from the address bar once it's read. On iPhone and iPad, the cookie above does send it to GitHub. The directions button, checklist links, and observation links open Apple Maps, Google Maps, eBird, or iNaturalist only when tapped. **Share effort** goes to the results email in the counter's own mail app, or wherever the counter sends it, or opens the compiler's web form or site with the count's effort in its address. The route stays on the phone.

The [privacy page](https://lizstanley.com/birdspotter/privacy/) has the full list for CBC Scout and Birdspotter. Each app's Help links to it.

## Birdspotter

Birdspotter is a phone app for any birder. It's at https://lizstanley.com/birdspotter/app/. It shows a map of where you are and lists recent sightings and eBird hotspots around you, or around a place you search for or pick on the map. It has no count areas, no count sessions, and no hours or distance. Use eBird for checklists. There's no account to make.

Install it the way you install [CBC Scout](#install-it): **Add to Home Screen** on iPhone and iPad (steps under **How to install** at the top), or **Install** on the bar at the top in Chrome on Android.

An eBird key is optional. Its first screen, shown until you tap **Continue**, has two parts. **iNaturalist sightings** is a switch, on by default, and the same setting as **iNaturalist sightings** in Settings; with it on, the phone sends iNaturalist your location or the place you pick and the days back, with no account. **eBird key (optional)** says a free eBird key adds far more sightings, notable and rare birds, and hotspots, and holds the key form with **Get your free eBird key**, as in [Add an eBird key](#add-an-ebird-key). **Continue** works with no key. With iNaturalist switched off and no key, the screen says Birdspotter shows no sightings until you turn on iNaturalist sightings or add an eBird key. Saving a key there also leaves the screen.

Without a key, the map and lists open with iNaturalist sightings. **Sightings** lists them under a boxed prompt that says what a key adds, with **Add eBird key**, which shows how to get one; **Hotspots** shows the same prompt. The prompt stays until a key is saved. With iNaturalist sightings hidden too, **Sightings** says how to get sightings and adds **Show iNaturalist sightings**. In a browser, and in installed apps on Android, a key saved in the web app or CBC Scout on the same device works here too. On iPhone and iPad, each home screen app keeps its own storage, so enter the key once in an installed Birdspotter. To add or change the key, open the menu at the top and tap **eBird key**.

- **Map:** tap the location button on the map to show where you are. Tap it again any time to bring the map back to you; a tap never turns location off. Location is on again the next time you open the app. To turn location off, block it for Birdspotter in the phone's settings. Once location is on, the map shows a dot for each place in the lists, with notable sightings in amber and iNaturalist sightings in purple, as in CBC Scout. Close places join into one gray or amber dot until you zoom in, and tapping a place shows what was reported there and a directions button (an arrow).
- **Place search:** type a town, park, or address in the box above the map and tap **Search**, then tap one of the matches. The map moves there, and the lists, the map's dots, and every distance and direction are from that place, as with **Search here** below. The name goes to OpenStreetMap's place search only when you tap **Search**. It works with location off. With the map hidden, the box hides too.
- **Search here:** move the map so a place, such as a park you plan to visit, is under the crosshair that marks the middle while the map moves, and tap the **Search here** pill at the bottom of the map. The pill shows once you move the map away from the place the lists use. It works with location off. A pin marks the place, and the lists, the map's dots, and every distance and direction are from that place. The **Around the pin** chip at the map's top left says so, and its **Near me** goes back to the lists around you and moves the map back to you. With location off, **Near me** turns it on, reads "Finding you…" while it waits, and keeps the place until Birdspotter finds you. If location is refused or cannot be found, the place stays. Turning location on with the map's location button keeps the place until you tap **Near me**. Each open starts around you, not around the picked place.
- **Sightings:** notable sightings, then recent sightings, nearest first, as in CBC Scout. Pick how many days back: 1, 3, 7, 14, or 30; Birdspotter keeps that choice until you change it. The **Species** field narrows both lists to one species picked from the suggestions, as in CBC Scout. **Refresh sightings** asks eBird for the latest sightings now, as in CBC Scout. Tapping the place and time under a species lists each place it was reported, nearest first, as in CBC Scout. **iNaturalist sightings** follow the eBird lists, as in CBC Scout, around you or the place you picked.
- **Hotspots:** **Hotspots to visit**, the hotspots around you ranked by the species reported there. Tap the species count to see which. The magnifying glass narrows the list by hotspot or species name, as in CBC Scout.
- **Map and list arrows:** work as in CBC Scout.
- **Directions:** every place shows its distance and direction from you, or from the place you picked, and a directions button (an arrow).
- **Settings:** open the menu and tap **Settings**. **Check eBird for new sightings**, **Show distances in**, **Map look**, and **iNaturalist sightings** work as in CBC Scout. **Search radius** sets how far the lists look, around you or around a picked place: 2, 5, 7.5, 10, 15, or 25 miles, or 3, 8, 12, 16, 25, or 40 km. The default is 7.5 miles (12 km). Switching units moves the radius to the nearest choice. Around you, the search moves with you once you're half that distance from where it started.

Like CBC Scout, it saves its own files on the phone, so it opens with no signal once it has opened with a signal since its last update. With no signal it shows the map and your location, and the street map is blank. On a weak signal that doesn't answer, it opens from the saved copy within about 4 seconds, which may be the previous release; the next open with a signal loads the newest one. Like CBC Scout, it keeps the last eBird data for up to 6 hours when the signal drops. A reopened app with no signal usually finds nothing saved, because the search follows your location. It keeps the eBird key, its settings and days back, whether you have left its first screen, whether location tracking is on, and copies of recent eBird and iNaturalist results in the phone's browser storage. It sends the key, your location or the place you picked, and the days back to eBird, your location or the place you picked and the days back to iNaturalist unless its sightings are hidden, and map views to OpenFreeMap. GitHub Pages sends its files. Each of them sees the phone's IP address. The [privacy page](https://lizstanley.com/birdspotter/privacy/) has the full list. Its settings and tracking are its own, apart from CBC Scout's. Its menu has **Help**, **About**, and **Feedback** as in CBC Scout, and its first screen links to Help. Like CBC Scout, it turns dark when the phone is set to dark, and its map follows **Map look**, light by default.

## Import your roster

You import people on the **Import / Export Participants** tab.

1. Pick the circle in **My Circles**. The import always goes into the circle that's selected.
2. Under **Import Participant Roster**, choose a `.csv`, `.xlsx`, or `.xls` file. Only the first sheet is read.
3. Match the columns. The app guesses each one from the header names, and you can change any guess.
   - **Email** is the only required column. Rows without a valid email are skipped. If the same email shows up again, the later row updates the same person.
   - **Name**, **Area**, **RSVP**, **Counter Type**, and **Notes** are optional.
   - So are the RSVP form's season answers: **Free on count day**, **Free from (time)**, **Free until (time)**, and **Drive or walk**. A row with a from or until time is a part of the day, and its times replace both saved times. Times like `7`, `7:30`, `7:30 pm`, and spreadsheet times are read; a time the app can't read, or a window that ends before it starts, is left out, and the preview counts those rows.
4. Check the value tables. For RSVP, counter type, free on count day, and drive or walk, the app lists each value it found in your file, like "Yes" or "Maybe", and what it'll be saved as. A blank RSVP is saved as Confirmed, and an RSVP the app doesn't recognize as No response. A free on count day or drive or walk answer it doesn't recognize is saved as Not given, which keeps what's saved. You can change any of them.
5. If your file has no RSVP column, choose the RSVP for people who are new this season. People already on this season's list keep theirs.
6. If the file is your mailing list, tick **This file is my current list**. Possible Outreach compares the Audubon list against it. Each person on the list gets the listed email as their Google Group email, unless you marked one yourself: yours never changes.
7. Read the preview. It shows the first 10 rows, and it warns you about rows that'll be skipped, emails that appear more than once, and area codes the circle doesn't have yet.
8. Click **Import**.

A column you skip, or a blank Area, keeps what's already saved for this season.

If you import the participant list you export from your Audubon circle page, the app recognizes it and skips the column matching. It adds new people and marks who's on the Audubon list. It never changes the RSVP, counter type, or area you already have for someone.

Not sure how to lay out your file? Under **What columns can I use?** there's a sample `.csv` and `.xlsx` with made-up people you can start from.

## Use it online

The site's home page is https://lizstanley.com/birdspotter/. It leads with Birdspotter and links to the Christmas Bird Count tools at https://lizstanley.com/birdspotter/cbc/ and to the privacy page for the phone apps at https://lizstanley.com/birdspotter/privacy/. The circle manager is hosted at https://lizstanley.com/birdspotter/cbc/manager/. Your data stays in your browser. It isn't sent to GitHub or any server, except area outlines, which the CBC data server stores to make short area links. Each address has its own browser database, so the hosted copy and a copy you run yourself don't share data. Use **Export Backup** to move data between them.

Every push to `main` runs the tests and redeploys through `.github/workflows/pages.yml`.

## Run it

```bash
npm install
npm run dev
```

Open `http://localhost:5173/cbc/manager/`. A new browser database starts empty.

CBC Scout runs from its own dev server:

```bash
npm run dev:cbc-scout
```

Open the `/cbc/scout/` address it prints. With the web app's dev server also running, CBC Scout gets the next port, a different address, so in dev the two don't share the saved eBird key. The built site serves all three apps from one address, so `npm run preview` and the hosted copy do.

Birdspotter runs the same way, with `npm run dev:birdspotter`, at `/app/`.

To build a static site:

```bash
npm run build
```

It writes the home page to `dist/index.html`, the CBC page to `dist/cbc/index.html`, and each app to the folder it is served from: `dist/app/`, `dist/cbc/manager/`, and `dist/cbc/scout/`. You can deploy `dist/` to any static host. Each visitor gets their own private database in their own browser.

Audubon's Christmas Bird Count site sends no CORS headers (the browser refuses to read it from another site), so both CBC apps read circles from the CBC data server, which reads Audubon's site. It allows requests from the hosted site and from the local dev and preview addresses.

Each address (`localhost:5173` for dev, `localhost:4173` for preview) has its own browser database. `npm run preview` serves the home page at `/`, Birdspotter at `/app/`, the CBC page at `/cbc/`, the circle manager at `/cbc/manager/`, and CBC Scout at `/cbc/scout/`.

Run the tests with `npm test`. They include integration tests that run the real schema, migrations, import, and backup code in an in-memory PGlite. `npm run test:local-db` runs the same database tests through the local database server. `npm run lint` and `npm run typecheck` run in CI on every pull request.

Why the app is built this way: [DESIGN.md](DESIGN.md).

## Back up your data

Browser storage can be cleared, and it doesn't move between computers. Use **Export Backup** after each import or big change. **Restore Backup** replaces the roster of every circle in the backup file, after you confirm.

The app asks the browser for persistent storage, so your data isn't evicted when disk space runs low. That doesn't protect you from clearing site data yourself.

In Chrome and Edge, **Auto-Save** keeps a backup file up to date on disk. Click it once and pick a file. The app rewrites that file after every change. After a browser restart, the button shows **Reconnect**. Click it once to allow writing again. To restore from that file, use **Restore Backup**.

## Keep your data in a folder

On a computer, you can keep the database in a folder you own instead of in the browser. It survives clearing browser data, every browser on that computer sees the same circles, and `psql` or any Postgres tool can open it. Download the server for Windows, macOS, or Linux from the [latest server release](https://github.com/lizmstanley/birdspotter/releases?q=cbc-local-db&expanded=true) and start it from a terminal. The downloads are not signed: [apps/cbc-local-db/README.md](apps/cbc-local-db/README.md) has the one-time step for each computer. With Node.js 22.18 or later, this works too:

```bash
npx @lizmstanley/cbc-local-db
```

Leave it running. It prints an address and a token. On the Help tab, under **Where your data lives**, choose **Local database server**, enter both, and click **Switch**. Keep **Copy my circles** checked the first time. It works in Chrome, Edge, and Firefox; Safari blocks the page from reaching it. In-browser storage stays the default. Options and the `psql` command: [apps/cbc-local-db/README.md](apps/cbc-local-db/README.md).

From a clone, `npm run cbc-db` starts the same server, with the same flags after `--`.

## Questions and ideas

If something's confusing, broken, or missing, or you have an idea that would help your count, tell me on [GitHub Discussions](https://github.com/lizmstanley/birdspotter/discussions). It's public, so please don't post volunteer names, emails, or backup files.

## License

The app is licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE.md). You can use, change, and share it for any noncommercial purpose. Anyone you share it with must also get the license terms and the `Required Notice:` line from [LICENSE.md](LICENSE.md).

Bird data comes from [eBird.org](https://ebird.org) and is subject to the [eBird API Terms of Use](https://www.birds.cornell.edu/home/ebird-api-terms-of-use/). The apps credit eBird.org, with a link, wherever they show that data: under each list, on the map, in map popups, and in exported KML. About in CBC Scout and Birdspotter, and Help in the web app, list every data source the app uses under **Data and credits**: eBird, iNaturalist in the phone apps, the National Audubon Society's Christmas Bird Count data in CBC Scout and the web app, OpenStreetMap and OpenFreeMap for the map, and OpenStreetMap's place search, Nominatim, in Birdspotter and the web app.

## Project structure

```text
birdspotter/
├── apps/
│   ├── cbc-manager/                 # The circle manager: its page, code, schema, and favicon (public/)
│   │   ├── db/
│   │   │   ├── migrations/          # Versioned, applied once each, recorded in schema_version
│   │   │   │   ├── 001_initial_schema.sql   # Tables, enums, and indexes, all scoped by circle_code
│   │   │   │   ├── 002_catch_up_unversioned_databases.sql
│   │   │   │   ├── 003_area_results_by_season.sql
│   │   │   │   ├── 004_area_counter_note.sql
│   │   │   │   ├── 005_parties.sql
│   │   │   │   ├── 006_party_routes.sql
│   │   │   │   ├── 007_circle_results_email.sql
│   │   │   │   ├── 008_person_group_email.sql
│   │   │   │   ├── 009_counter_records.sql
│   │   │   │   ├── 010_participation_areas.sql
│   │   │   │   └── 011_group_email_chosen.sql
│   │   │   └── views.sql            # Assignments, open areas, reminders, outreach, party effort (re-applied on every start)
│   │   ├── src/
│   │   │   ├── db/
│   │   │   │   ├── migrations.ts    # Migration runner and file parsing
│   │   │   │   ├── cbcDb.ts         # Database class the app uses
│   │   │   │   ├── circles.ts, areas.ts, roster.ts, people.ts, notes.ts, participationAreas.ts, seasons.ts, parties.ts, readModels.ts, backup.ts   # Queries by concern
│   │   │   │   ├── personEmails.ts  # Email checks and backfills for restore and the legacy move
│   │   │   │   ├── personStatusHistory.ts   # Starting status history row for people added with none
│   │   │   │   ├── legacySingleCircle.ts    # One-time move from the first single-circle format
│   │   │   │   ├── pgliteDb.ts      # Browser setup: IndexedDB storage and bundled migrations
│   │   │   │   ├── httpDbClient.ts, openCbcDb.ts   # The local database server's client, and the choice between the two
│   │   │   │   └── *.integration.test.ts    # Real PGlite, in memory
│   │   │   ├── services/            # eBird, Audubon, KML parsing, import checks
│   │   │   ├── hooks/               # App state and actions
│   │   │   ├── components/          # Tabs, dialogs, the map (components/map/), and roster import (components/import/)
│   │   │   ├── App.tsx
│   │   │   └── main.tsx
│   │   ├── index.html
│   │   └── package.json
│   ├── cbc-local-db/                # Optional local database server for the circle manager, published to npm as @lizmstanley/cbc-local-db
│   ├── birdspotter/                 # Birdspotter: its page, its code, and its manifest, icons, and service worker (public/), on the birding core only
│   └── cbc-scout/                   # CBC Scout: its page (index.html), its code (src/), and its public/ files
├── site/                            # The home page and the CBC page: plain HTML, no script
├── .agents/skills/                  # Agent skills, such as circle-maps-from-images: area outlines from scanned area maps
├── packages/
│   └── birding-core/                # eBird, nearby lists, location, map, and install code any birding app can use
├── DESIGN.md
├── LICENSE.md
├── package.json
├── tsconfig.json
└── vite.config.ts
```

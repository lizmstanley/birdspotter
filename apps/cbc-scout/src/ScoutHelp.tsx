import { DISTANCE_UNIT_NAMES, type DistanceUnit } from '@birdspotter/birding-core/distanceUnit.ts';
import { NEAR_ME_KM, NEAR_ME_MILES } from './circleSearch.ts';

/** CBC Scout's own Help sections, after the ones every app shares. */
export function ScoutHelp({ distanceUnit }: { readonly distanceUnit: DistanceUnit }) {
  return (
    <>
      <h2>What CBC Scout does not do</h2>
      <p>
        CBC Scout does not record the birds you count. Report species and numbers the way your compiler asks, such as
        an eBird checklist shared with your compiler or a paper count sheet. CBC Scout records only your party&apos;s
        effort: hours, distance, and participants.
      </p>

      <h2>Your areas</h2>
      <p>
        Your compiler sends your count area as a link or a QR code. Open the link, or open{' '}
        <strong>Your areas</strong> from the menu and tap <strong>Paste link</strong> and paste it, or tap{' '}
        <strong>Scan QR code</strong> and point the camera at the QR code. The area can come with a note from your
        compiler, such as where to meet or which feeders you may visit. It shows on the <strong>Notes</strong> tab under the map, and on <strong>Your areas</strong>.
      </p>
      <p>
        CBC Scout keeps every area it loads, with one active at a time. With more than one, tap <strong>Make active</strong> on
        <strong>Your areas</strong>. <strong>Remove area</strong> takes that area off the phone.
      </p>
      <p>
        With no link, tap <strong>Find circle</strong> on <strong>Your areas</strong> and type the circle&apos;s code,
        such as MNMI, or a word from its name. Or tap <strong>Circles near me</strong> to list the circles within {NEAR_ME_MILES}{' '}
        miles ({NEAR_ME_KM} km) of you, nearest first; it needs location on. The first search downloads Audubon&apos;s circle list, which needs a signal; after that the phone keeps it, and searching works with no signal. Tap your circle to keep it
        on the phone. It
        shows the circle&apos;s leaders and the count date when Audubon lists them, and a link to the circle&apos;s
        Audubon page, so you can ask the compiler for an area. The leaders are read each time and never kept on the
        phone. The map shows the circle, and{' '}
        <strong>Sightings</strong> and <strong>Hotspots</strong> cover the whole circle. A circle has no notes, edge
        cue, or saved street map. When you later load an area link for the same circle, the area takes the
        circle&apos;s place.
      </p>
      <p>
        With an area loaded, the map shows the count circle and the area&apos;s outline. <strong>Sightings</strong>{' '}
        and <strong>Hotspots</strong> list only what is in your area, and the map shows only those places. With a route
        line instead of a shape, both cover the whole circle.
      </p>
      <p>
        eBird sends only the latest report of each species in a search. With an area shape loaded and an eBird key
        saved, CBC Scout also searches just around your area and asks about each hotspot in it by its eBird ID, so a
        newer report elsewhere in the circle usually does not hide a report in your area. A newer report just outside
        your area can still hide one from a place that is not a hotspot, or from a hotspot eBird did not answer for.
      </p>
      <p>
        iNaturalist sightings cover the same circle and keep to your area the same way. They need no eBird key: with
        none saved, <strong>Sightings</strong> still lists them, and the map shows their purple dots. With an area loaded, the place sent to iNaturalist is the circle&apos;s center, as for eBird.
      </p>
      <p>
        These sightings are recent eBird and iNaturalist reports, there to help you know what to look for on count
        day. They are not count records: only what your count&apos;s own parties find counts.
      </p>

      <h2>Habitat spots on the Bloomington count</h2>
      <p>
        On a Bloomington, Minnesota (MNBL) circle or area, the map shows likely spots from bloomingtoncbc.org:
        springs, bluffs, conifer roosts, wetlands, and more, with a marker for each kind. With an area loaded it shows
        your area&apos;s spots; with a circle and no area, the whole circle&apos;s. Tap a spot for a short summary: its
        habitat, how to reach it, up to 3 birds to look for, how far away it is, and directions. Tap{' '}
        <strong>More in Habitats</strong> to open its row in the list.
      </p>
      <p>
        The <strong>Habitats</strong> tab lists the same spots, nearest first once location is on, each with its
        distance and a directions button. Tap a spot&apos;s name for its access note, the forecast, the weather note,
        and each bird to look for with how the weather and effort suit it and how to find it. The spots and the tab
        work with or without an eBird key.
      </p>
      <p>
        CBC Scout asks bloomingtoncbc.org for the spots each time it opens, and when you switch to Bloomington from
        another circle or set the spots to Show. It keeps the last good copy on the phone, so after one load they show
        with no signal. Nothing about you or your area goes with the request. Other
        circles have no spots, and CBC Scout asks for nothing there. To hide them, and stop the request, open{' '}
        <strong>Settings</strong> and set <strong>Habitat spots on the map and Habitats tab</strong> to Hide.
      </p>

      <h2>Crossing your area&apos;s edge</h2>
      <p>
        With an area loaded and location on, the phone buzzes or beeps when you cross the edge of your area or the
        circle: once when you walk in toward your area, twice when you walk out of it or out of the circle. It waits
        until you are clearly past the edge, so standing on it or walking along it sets off nothing, and the line above
        the map changes at the same time. An iPhone beeps instead of buzzing, and not with its ringer on silent. To
        turn it off, open <strong>Settings</strong> from the menu.
      </p>
      <p>
        It works only while CBC Scout is open and the screen is on. A running count keeps the screen on unless paused; without one,
        the screen locks as usual and the cue stops. After CBC Scout opens, or the screen comes back on, the cue
        starts once you tap anywhere on it.
      </p>

      <h2>The street map with no signal</h2>
      <p>
        The street map needs a signal to draw, unless you save it first. With a signal, open{' '}
        <strong>Your areas</strong> and tap <strong>Save street map</strong> on the active area. CBC Scout saves the
        map over your area and says when it is done. With no signal the map then shows streets, water, and labels
        across your area, at every zoom. <strong>Remove street map</strong> takes it off the phone, and so does{' '}
        <strong>Remove area</strong>.
      </p>

      <h2>The count session</h2>
      <p>
        Effort tracking is experimental. Please use it, and also keep a backup of your hours and distance, such as an
        eBird checklist with tracking on or notes on paper. To hide the count bar, open <strong>Settings</strong> and
        set <strong>Effort tracking</strong> to Off. That pauses a running count; turn it back on to resume or share
        it.
      </p>
      <p>
        Tap <strong>Start count</strong> to record your party&apos;s hours and {DISTANCE_UNIT_NAMES[distanceUnit]}.
        While CBC Scout stays open on screen, it keeps the screen on, draws your route, and sorts each stretch into
        travel by vehicle or by foot, from your speed.
      </p>
      <p>
        To save battery, open <strong>Settings</strong> and hide your route or your location on the map. The count
        still records its hours and {DISTANCE_UNIT_NAMES[distanceUnit]}, the line above the map still says where you
        are, and the edge buzz or beep still works.
      </p>
      <p>
        If you already track your route in eBird, tap <strong>Type in effort</strong> instead, so CBC Scout records
        nothing and saves battery. Enter the date, your start and stop times, the participants, and the hours and{' '}
        {DISTANCE_UNIT_NAMES[distanceUnit]} by vehicle and by foot. Take the numbers from your eBird checklists, and
        split them between vehicle and foot yourself. Tap <strong>Save</strong>, and your effort shows and shares the
        same as a stopped count&apos;s. It stays on the phone until you remove it. To fix a typed number, tap{' '}
        <strong>Remove</strong> and type it in again; only the participants can change after you save.
      </p>
      <p>
        While the count runs, a bar under the map shows the time and distance so far and how you are traveling. Tap{' '}
        <strong>By foot</strong> or <strong>By vehicle</strong> to switch: the new mode holds from then on, whatever
        your speed, until you switch again. Tap <strong>Pause</strong> for lunch or a drive you are not counting: no
        hours or {DISTANCE_UNIT_NAMES[distanceUnit]} add up, and the screen can lock, until you tap{' '}
        <strong>Resume</strong>. The arrow at the right end of the bar opens the number of participants and
        each route stretch, where you can change any stretch&apos;s mode. Tap <strong>+</strong> or{' '}
        <strong>−</strong> to change the number of participants, or type it.
      </p>
      <p>
        If you leave the area the count started in, or the circle when your area is a route line, CBC Scout pauses
        the count. It waits until you are clearly past the edge, as the edge cue does, then stops hours and{' '}
        {DISTANCE_UNIT_NAMES[distanceUnit]} from your first location clearly past it. A warning covers the screen: tap{' '}
        <strong>Keep paused</strong> or <strong>Stop count</strong>. It also pauses when you are outside as CBC Scout
        reopens or location comes back on. A count started outside your area, once CBC Scout knows where you are, keeps
        running until you come in and leave again. When you come back in, CBC Scout asks whether to resume; it never resumes
        on its own. If you tap <strong>Resume</strong> while still outside, it asks first, then counts outside your
        area until you come back in, pause, or stop. With no area loaded, or with another area active, nothing pauses.
      </p>
      <p>
        After <strong>Stop</strong>, the arrow on the count bar opens your effort. <strong>Share effort</strong> sends it
        the way your compiler chose, and the area link carries that choice. If your compiler changes it, load the
        area&apos;s new link before you share. Your route stays on the phone.
      </p>
      <p>
        By email, the default, <strong>Share effort</strong> opens a new email to the results email in the link, in your
        mail app, with the circle and area in the subject and your party&apos;s line of the count sheet as the body.
        Check it and tap send.
      </p>
      <p>
        When the link names no results email or web form, <strong>Share effort</strong> opens your
        phone&apos;s share sheet with the same text, so you can pick mail, a text message, or any other app. Where the
        phone has no share sheet, it copies the text for you to paste into a message to your compiler.
      </p>
      <p>
        When your compiler set a web form or site, <strong>Share effort</strong> opens it in your browser, with your
        area, date, times, hours, miles, and participants filled in where the compiler asked for them. Check the form
        and submit it. When your compiler chose not to share from the app, there is no <strong>Share effort</strong>.
      </p>
      <p>
        A count on a circle you found by search, with no area link, shares through the share sheet with the line{' '}
        <strong>Area #: [fill in before sharing]</strong>. Put your area number there before you send it.
      </p>
      <p>
        The phone also keeps the saved areas and circles and the count session with its route, or the effort you typed
        in. With an area or circle active, the place sent to eBird is the circle&apos;s center, not your location.
      </p>
    </>
  );
}

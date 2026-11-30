import { DISTANCE_UNIT_NAMES, type DistanceUnit } from '@birdspotter/birding-core/distanceUnit.ts';

/** CBC Scout's own Help sections, after the ones every app shares. */
export function ScoutHelp({ distanceUnit }: { readonly distanceUnit: DistanceUnit }) {
  return (
    <>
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
        With an area loaded, the map shows the count circle and the area&apos;s outline. <strong>Sightings</strong>{' '}
        and <strong>Hotspots</strong> list only what is in your area, and the map shows only those places. With a route
        line instead of a shape, both cover the whole circle.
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
        Tap <strong>Start count</strong> to record your party&apos;s hours and {DISTANCE_UNIT_NAMES[distanceUnit]}.
        While CBC Scout stays open on screen, it keeps the screen on, draws your route, and sorts each stretch into
        travel by vehicle or by foot, from your speed.
      </p>
      <p>
        While the count runs, a bar under the map shows the time and distance so far and how you are traveling. Tap{' '}
        <strong>By foot</strong> or <strong>By vehicle</strong> to switch: the new mode holds from then on, whatever
        your speed, until you switch again. Tap <strong>Pause</strong> for lunch or a drive you are not counting: no
        hours or {DISTANCE_UNIT_NAMES[distanceUnit]} add up, and the screen can lock, until you tap{' '}
        <strong>Resume</strong>. <strong>Details</strong> opens the number of participants and each route
        stretch, where you can change any stretch&apos;s mode.
      </p>
      <p>
        After <strong>Stop</strong>, <strong>Share totals</strong> sends your party&apos;s line of the count sheet as
        text. The last line, the party code, holds the same totals as a code, with your route: where you went,
        without times, so the compiler can see which roads were covered.
      </p>
      <p>
        When your compiler set a results email, the area link carries it, and <strong>Share totals</strong> opens a
        new email to that address in your mail app, with the circle and area in the subject and the totals as the
        body. Check it and tap send. <strong>Share another way</strong> sends the same text through your
        phone&apos;s share sheet, or copies it. With no results email in the link, <strong>Share totals</strong>{' '}
        does that, to wherever you send it. If your compiler changes the address, load the area&apos;s new link
        before you share.
      </p>
      <p>
        The phone also keeps the saved areas and the count session with its route. With an area loaded, the place
        sent to eBird is the circle&apos;s center, not your location.
      </p>
    </>
  );
}

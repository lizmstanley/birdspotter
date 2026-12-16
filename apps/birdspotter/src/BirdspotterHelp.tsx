/** Birdspotter's own Help sections, after the ones every app shares. */
export function BirdspotterHelp() {
  return (
    <>
      <h2>The eBird key is optional</h2>
      <p>
        The first time you open Birdspotter, it asks two things. <strong>iNaturalist sightings</strong> is on unless you
        switch it off; the phone then sends iNaturalist your location or the place you pick, and the days back. No
        account is needed. The <strong>eBird key</strong> is optional. A free eBird key adds far more sightings, notable
        and rare birds, and hotspots. Tap <strong>Continue</strong> with or without one. With iNaturalist sightings off
        and no key, Birdspotter shows no sightings until you turn them on or add a key.
      </p>
      <p>
        Without a key, the map shows iNaturalist sightings as purple dots, and <strong>Sightings</strong> lists them
        under a box that says what a key adds, with <strong>Add eBird key</strong> and <strong>Get a free key</strong>.{' '}
        <strong>Hotspots</strong> shows the same box. It stays until you save a key. To add or change the key any time,
        open the menu and tap <strong>eBird key</strong>. The phone keeps a note that you have left the first screen, so it
        does not show again.
      </p>

      <h2>Birds around another place</h2>
      <p>
        To see what is around a place other than where you are, such as a park you plan to visit, type its name in the
        box above the map and tap <strong>Search</strong>, then tap the place in the list. The search goes to
        OpenStreetMap only when you tap <strong>Search</strong>, not as you type. Or move the map so the
        place is under the crosshair that marks the middle while the map moves. Once the map is off the place the lists
        use, a <strong>Search here</strong> pill shows at the bottom of the map. Tap it. Both work with location off. A
        pin marks the place, and the lists, the map&apos;s dots, and every distance and direction are from that place,
        as far out as the search radius in Settings. While a place is marked, the <strong>Around the pin</strong> chip
        at the map&apos;s top left says so. Tap <strong>Near me</strong> on it to go back to the lists around you and move the map
        back to you. With location off, <strong>Near me</strong> turns it on and keeps the place until Birdspotter finds
        you. If location is refused or cannot be found, the place stays. Turning location on with the map&apos;s location
        button keeps the place until you tap <strong>Near me</strong>. Each time you open Birdspotter, the lists start
        around you.
      </p>
    </>
  );
}

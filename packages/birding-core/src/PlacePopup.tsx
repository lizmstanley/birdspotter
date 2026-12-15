import type { DistanceUnit } from './distanceUnit.ts';
import { inatCreditText, inatObservationUrl, inatReportText, type InatSighting } from './inaturalist.ts';
import type { MapPlace } from './mapPlaces.ts';
import { measureFrom, type LngLat, type NearbyRow, type Place } from './nearby.ts';
import { PlaceWhere } from './NearbyRows.tsx';
import { useMinuteClock } from './useMinuteClock.ts';

interface PlacePopupProps {
  readonly place: MapPlace;
  /** The point the distance and direction are measured from, or null to show neither. */
  readonly origin: LngLat | null;
  readonly distanceUnit: DistanceUnit;
}

function speciesText(place: MapPlace): string | null {
  const { notableSpecies, otherSpeciesCount } = place;
  if (notableSpecies.length === 0 && otherSpeciesCount === 0) return 'No recent sightings reported here.';
  if (otherSpeciesCount === 0) return null;
  if (notableSpecies.length === 0) return `${otherSpeciesCount} species reported`;
  return `${otherSpeciesCount} other species reported`;
}

interface InatPopupProps {
  readonly sighting: InatSighting;
  readonly row: NearbyRow<Place>;
  readonly distanceUnit: DistanceUnit;
}

/** A tapped iNaturalist sighting: the species, where and when, its credit, its observation link, and the way there. */
function InatPopup({ sighting, row, distanceUnit }: InatPopupProps) {
  const now = useMinuteClock();
  return (
    <div className="birding-place-popup">
      <strong>{sighting.comName}</strong>
      <span className="birding-place-kind">iNaturalist</span>
      <p>{inatReportText(sighting, now)}</p>
      <p>
        {inatCreditText(sighting)}.{' '}
        <a href={inatObservationUrl(sighting.id)} target="_blank" rel="noreferrer">
          Observation
        </a>
      </p>
      <PlaceWhere row={row} placeName={sighting.locName || sighting.comName} distanceUnit={distanceUnit} />
    </div>
  );
}

/**
 * What a tapped map place shows: its name, the notable species there, the other species count, and the way there; or
 * for an iNaturalist sighting, that sighting.
 */
export function PlacePopup({ place, origin, distanceUnit }: PlacePopupProps) {
  const row = { item: place, ...measureFrom(origin, place), isInRegion: false };
  if (place.inatSighting) return <InatPopup sighting={place.inatSighting} row={row} distanceUnit={distanceUnit} />;
  const text = speciesText(place);
  return (
    <div className="birding-place-popup">
      <strong>{place.name}</strong>
      {place.isHotspot && <span className="birding-place-kind">Hotspot</span>}
      {place.notableSpecies.length > 0 && (
        <p>
          <span className="birding-nearby-notable">Notable</span> {place.notableSpecies.join(', ')}
        </p>
      )}
      {text && <p>{text}</p>}
      <PlaceWhere row={row} placeName={place.name} distanceUnit={distanceUnit} />
    </div>
  );
}

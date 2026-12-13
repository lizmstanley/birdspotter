import type { DistanceUnit } from '@birdspotter/birding-core/distanceUnit.ts';
import { measureFrom, type LngLat } from '@birdspotter/birding-core/nearby.ts';
import { PlaceWhere } from '@birdspotter/birding-core/NearbyRows.tsx';
import { popupTargetsText } from './habitatRows.ts';
import type { MicrohabitatSpot } from './microhabitats.ts';

interface SpotPopupProps {
  readonly spot: MicrohabitatSpot;
  /** The point the distance and direction are measured from, or null to show neither. */
  readonly origin: LngLat | null;
  readonly distanceUnit: DistanceUnit;
  readonly onOpenRow: (spotId: string) => void;
}

/** A tapped habitat spot's summary, short enough for a phone: the full notes live in its Habitats row. */
export function SpotPopup({ spot, origin, distanceUnit, onOpenRow }: SpotPopupProps) {
  const row = { item: spot, ...measureFrom(origin, spot), isInRegion: false };
  const birds = popupTargetsText(spot.targets);
  return (
    <div className="birding-place-popup scout-spot-popup">
      <strong>{spot.name}</strong>
      <p>
        {spot.habitatLabel}. {spot.accessLabel}.
      </p>
      {birds && <p>{birds}</p>}
      <PlaceWhere row={row} placeName={spot.name} distanceUnit={distanceUnit} />
      <button type="button" className="scout-spot-more" onClick={() => onOpenRow(spot.id)}>
        More in Habitats
      </button>
    </div>
  );
}

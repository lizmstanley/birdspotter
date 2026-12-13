import type { MicrohabitatSet, MicrohabitatSpot } from './microhabitats.ts';

interface SpotPopupProps {
  readonly spot: MicrohabitatSpot;
  readonly set: Pick<MicrohabitatSet, 'forecastLabel' | 'attribution'>;
}

/** What a tapped habitat spot shows: the place, how to reach it, the forecast, the birds to look for, and the credit. */
export function SpotPopup({ spot, set }: SpotPopupProps) {
  return (
    <div className="birding-place-popup scout-spot-popup">
      <strong>{spot.name}</strong>
      <p>
        {spot.habitatLabel}. {spot.accessLabel}.
      </p>
      {spot.accessNote && <p>{spot.accessNote}</p>}
      {set.forecastLabel && <p className="scout-spot-forecast">{set.forecastLabel}</p>}
      {spot.weatherNote && <p>{spot.weatherNote}</p>}
      {spot.targetSpecies.length > 0 && <p>Look for: {spot.targetSpecies.join(', ')}</p>}
      <p className="scout-spot-credit">{set.attribution}</p>
    </div>
  );
}

import { useState, type ReactNode } from 'react';
import {
  ebirdChecklistUrl,
  notableReportLabel,
  type EbirdHotspot,
  type EbirdObservation,
} from './ebird.ts';
import { directionsUrl } from './directions.ts';
import { DisclosureMarker } from './DisclosureMarker.tsx';
import { DirectionsIcon } from './icons.tsx';
import type { DistanceUnit } from './distanceUnit.ts';
import { formatDistance, type CompassPoint, type NearbyRow, type Place } from './nearby.ts';
import { sightingAgeText } from './sightingAge.ts';

interface SightingRowProps {
  readonly row: NearbyRow<EbirdObservation>;
  readonly isNotable: boolean;
  readonly now: Date;
  readonly distanceUnit: DistanceUnit;
  /** Shown under the row while its report line is open; null for a report line that does not open. */
  readonly places: ReactNode;
}

/** A species's latest report. The species links to its checklist; the report line opens `places` under the row. */
export function SightingRow({ row, isNotable, now, distanceUnit, places }: SightingRowProps) {
  const [isPlacesOpen, setIsPlacesOpen] = useState(false);
  const { comName, howMany, locName, obsDt, subId } = row.item;
  const report = `${locName}, ${sightingAgeText(obsDt, now) ?? obsDt}`;
  return (
    <li className={isNotable ? 'birding-nearby-row birding-nearby-row-notable' : 'birding-nearby-row'}>
      <div className="birding-nearby-place">
        <a className="birding-nearby-checklist" href={ebirdChecklistUrl(subId)} target="_blank" rel="noreferrer">
          {isNotable && (
            <span className="birding-nearby-notable">{notableReportLabel(row.item)}</span>
          )}
          <strong>{comName}</strong> <span className="birding-nearby-count">{howMany ?? 'X'}</span>
        </a>
        {places ? (
          <button
            type="button"
            className="birding-nearby-detail birding-places-toggle"
            aria-expanded={isPlacesOpen}
            aria-label={`${report}. Every place reported`}
            onClick={() => setIsPlacesOpen(!isPlacesOpen)}
          >
            <DisclosureMarker />
            {report}
          </button>
        ) : (
          <div className="birding-nearby-detail">{report}</div>
        )}
      </div>
      <PlaceWhere row={row} placeName={locName} distanceUnit={distanceUnit} />
      {isPlacesOpen && places}
    </li>
  );
}

interface SpeciesPlaceRowProps {
  readonly row: NearbyRow<EbirdObservation>;
  readonly now: Date;
  readonly distanceUnit: DistanceUnit;
}

/** One place a species was reported, under that species's row. */
export function SpeciesPlaceRow({ row, now, distanceUnit }: SpeciesPlaceRowProps) {
  const { howMany, locName, obsDt, subId } = row.item;
  return (
    <li className="birding-nearby-row">
      <a className="birding-nearby-place" href={ebirdChecklistUrl(subId)} target="_blank" rel="noreferrer">
        <strong>{locName}</strong> <span className="birding-nearby-count">{howMany ?? 'X'}</span>
        <div className="birding-nearby-detail">{sightingAgeText(obsDt, now) ?? obsDt}</div>
      </a>
      <PlaceWhere row={row} placeName={locName} distanceUnit={distanceUnit} />
    </li>
  );
}

interface HotspotRowProps {
  readonly row: NearbyRow<EbirdHotspot>;
  readonly reason?: ReactNode;
  readonly distanceUnit: DistanceUnit;
}

export function HotspotRow({ row, reason, distanceUnit }: HotspotRowProps) {
  return (
    <li className="birding-nearby-row">
      <div className="birding-nearby-place">
        <strong>{row.item.locName}</strong>
        {reason && <div className="birding-nearby-reason">{reason}</div>}
      </div>
      <PlaceWhere row={row} placeName={row.item.locName} distanceUnit={distanceUnit} />
    </li>
  );
}

interface PlaceWhereProps {
  readonly row: NearbyRow<Place>;
  readonly placeName: string;
  readonly distanceUnit: DistanceUnit;
}

function distanceText(miles: number, direction: CompassPoint | null, unit: DistanceUnit): string {
  const distance = formatDistance(miles, unit);
  return direction ? `${distance} ${direction}` : distance;
}

export function PlaceWhere({ row, placeName, distanceUnit }: PlaceWhereProps) {
  return (
    <div className="birding-nearby-where">
      {row.miles !== null && <span className="birding-nearby-distance">{distanceText(row.miles, row.direction, distanceUnit)}</span>}
      <a
        className="birding-nearby-directions"
        href={directionsUrl(row.item, navigator.userAgent, navigator.maxTouchPoints)}
        target="_blank"
        rel="noreferrer"
        aria-label={`Directions to ${placeName}`}
      >
        <DirectionsIcon />
      </a>
    </div>
  );
}

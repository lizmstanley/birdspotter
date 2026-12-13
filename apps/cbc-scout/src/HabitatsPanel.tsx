import { useEffect, useMemo, useRef, useState } from 'react';
import { DisclosureMarker } from '@birdspotter/birding-core/DisclosureMarker.tsx';
import type { DistanceUnit } from '@birdspotter/birding-core/distanceUnit.ts';
import { EmptyState } from '@birdspotter/birding-core/EmptyState.tsx';
import type { LngLat, NearbyRow } from '@birdspotter/birding-core/nearby.ts';
import { PlaceWhere } from '@birdspotter/birding-core/NearbyRows.tsx';
import { habitatRows, targetFitNotes } from './habitatRows.ts';
import type { MicrohabitatSet, MicrohabitatSpot, MicrohabitatTarget } from './microhabitats.ts';

/** A map popup's ask to open one spot's row. A new object for each tap, so tapping the same spot again still scrolls. */
export interface SpotRowRequest {
  readonly spotId: string;
}

const NOT_LOADED =
  'The habitat spots have not loaded yet. They come from bloomingtoncbc.org once the phone has a signal, and stay ' +
  'on the phone after that.';

type SetNotes = Pick<MicrohabitatSet, 'forecastLabel' | 'attribution'>;

function TargetItem({ target }: { readonly target: MicrohabitatTarget }) {
  const notes = targetFitNotes(target);
  return (
    <li>
      <strong>{target.species}</strong>
      {notes.length > 0 && ` (${notes.join('; ')})`}
      {target.tactic && `: ${target.tactic}`}
    </li>
  );
}

function SpotDetails({ spot, set }: { readonly spot: MicrohabitatSpot; readonly set: SetNotes }) {
  return (
    <div className="scout-habitat-details">
      {spot.detail && (
        <p>
          <strong>Habitat:</strong> {spot.detail}
        </p>
      )}
      {spot.accessNote && (
        <p>
          <strong>Access:</strong> {spot.accessNote}
        </p>
      )}
      {set.forecastLabel && <p className="scout-spot-forecast">{set.forecastLabel}</p>}
      {spot.weatherNote && <p>{spot.weatherNote}</p>}
      {spot.targets.length > 0 && (
        <ul className="scout-habitat-targets">
          {spot.targets.map((target) => (
            <TargetItem key={target.species} target={target} />
          ))}
        </ul>
      )}
      <p className="scout-spot-credit">{set.attribution}</p>
    </div>
  );
}

interface HabitatRowProps {
  readonly row: NearbyRow<MicrohabitatSpot>;
  readonly set: SetNotes;
  readonly isOpen: boolean;
  readonly onToggle: (isOpen: boolean) => void;
  readonly distanceUnit: DistanceUnit;
}

function HabitatRow({ row, set, isOpen, onToggle, distanceUnit }: HabitatRowProps) {
  const spot = row.item;
  return (
    <li className="birding-nearby-row" data-spot-id={spot.id}>
      <details
        className="birding-nearby-place birding-disclosure"
        open={isOpen}
        onToggle={(event) => onToggle(event.currentTarget.open)}
      >
        <summary>
          <DisclosureMarker />
          <span>
            <strong>{spot.name}</strong>
            <span className="birding-nearby-detail scout-habitat-kind">
              {spot.habitatLabel}. {spot.accessLabel}.
            </span>
          </span>
        </summary>
        {isOpen && <SpotDetails spot={spot} set={set} />}
      </details>
      <PlaceWhere row={row} placeName={spot.name} distanceUnit={distanceUnit} />
    </li>
  );
}

interface HabitatsPanelProps {
  /** The circle's spots file, or null while none has loaded. */
  readonly set: MicrohabitatSet | null;
  /** The spots the map shows: the area's, or the whole circle's with no area. */
  readonly spots: readonly MicrohabitatSpot[];
  readonly origin: LngLat | null;
  readonly distanceUnit: DistanceUnit;
  /** The row a map popup asked to open, or null. */
  readonly request: SpotRowRequest | null;
}

/** The habitat spots the map shows, nearest first, each opening to its notes, forecast, and birds. Needs no eBird key. */
export function HabitatsPanel({ set, spots, origin, distanceUnit, request }: HabitatsPanelProps) {
  const rows = useMemo(() => habitatRows(spots, origin), [spots, origin]);
  const [openIds, setOpenIds] = useState<ReadonlySet<string>>(() => new Set(request ? [request.spotId] : []));
  const [shownRequest, setShownRequest] = useState(request);
  if (request !== shownRequest) {
    setShownRequest(request);
    if (request) setOpenIds((ids) => new Set([...ids, request.spotId]));
  }
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (!request) return;
    const row = listRef.current?.querySelector(`[data-spot-id="${CSS.escape(request.spotId)}"]`);
    // An open row can be taller than the panel; its name stays in view.
    row?.scrollIntoView({ block: 'start' });
  }, [request]);

  function toggle(spotId: string, isOpen: boolean): void {
    setOpenIds((ids) => {
      if (ids.has(spotId) === isOpen) return ids;
      const next = new Set(ids);
      if (isOpen) next.add(spotId);
      else next.delete(spotId);
      return next;
    });
  }

  return (
    <section className="birding-panel birding-nearby" aria-label="Habitats">
      <h2>Habitat spots</h2>
      {!set && (
        <EmptyState text={NOT_LOADED} />
      )}
      {set && rows.length === 0 && <EmptyState text="No habitat spots in this area." />}
      {set && rows.length > 0 && (
        <ul className="birding-nearby-list" ref={listRef}>
          {rows.map((row) => (
            <HabitatRow
              key={row.item.id}
              row={row}
              set={set}
              isOpen={openIds.has(row.item.id)}
              onToggle={(isOpen) => toggle(row.item.id, isOpen)}
              distanceUnit={distanceUnit}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

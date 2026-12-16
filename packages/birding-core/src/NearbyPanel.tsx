import { useId, useMemo, useState, type ReactNode } from 'react';
import type { DistanceUnit } from './distanceUnit.ts';
import type { EbirdObservation } from './ebird.ts';
import type { LiveLocation } from './locationTracking.ts';
import { BACK_DAY_CHOICES, MAX_BACK_DAYS, type RefreshMinutes } from './settings.ts';
import {
  groupSightings,
  isRecentSightingsHidden,
  noRecentSightingsText,
  onlySpecies,
  sightingOrder,
  sortReports,
  sortSightings,
  speciesChoices,
  type LngLat,
  type NearbyRow,
  type RegionTest,
  type SightingOrder,
  type SpeciesChoice,
} from './nearby.ts';
import { EmptyState } from './EmptyState.tsx';
import { InatSightings, isInatListShown } from './InatSightings.tsx';
import { ebirdCodesByName, inatRows, withInatChoices, withSpeciesCodes } from './inatSpecies.ts';
import { RowGroups, type GroupTitles } from './RowGroups.tsx';
import { SightingRow } from './NearbyRows.tsx';
import { EbirdCredit, NearbyStatus } from './NearbyStatus.tsx';
import { SpeciesPlaces, type PlacesSource } from './SpeciesPlaces.tsx';
import { isListShown, isSightingsSkeletonShown } from './nearbyProgress.ts';
import { SkeletonRows } from './SkeletonRows.tsx';
import { SpeciesPicker } from './SpeciesPicker.tsx';
import { useMinuteClock } from './useMinuteClock.ts';
import type { InatData } from './useInatSightings.ts';
import type { NearbyData } from './useNearbyData.ts';

interface NearbyPanelProps {
  readonly isInRegion: RegionTest | null;
  /** Null to list every place in one group, as when there is no region. */
  readonly groupTitles: GroupTitles | null;
  readonly data: NearbyData;
  /** iNaturalist's sightings over the same search, or null when they are hidden. */
  readonly inat: InatData | null;
  readonly live: LiveLocation;
  /** The point the rows are measured from, or null to show them unmeasured. */
  readonly origin: LngLat | null;
  readonly distanceUnit: DistanceUnit;
  readonly backDays: number;
  readonly onBackDaysChange: (backDays: number) => void;
  /** Null when the lists are one copy that is never refreshed, whose days back cannot change. */
  readonly refreshMinutes: RefreshMinutes | null;
  readonly onFixKey: () => void;
  /** The app's next steps for an empty Recent sightings list, after the core's. */
  readonly emptyActions?: ReactNode;
  /** Shown in place of the eBird lists while there is no eBird key; absent with one. */
  readonly keyNeeded?: ReactNode;
}

interface SightingContext {
  readonly placesSource: PlacesSource | null;
  readonly origin: LngLat | null;
  readonly isInRegion: RegionTest | null;
  readonly now: Date;
  readonly distanceUnit: DistanceUnit;
}

function renderSighting(row: NearbyRow<EbirdObservation>, isNotable: boolean, context: SightingContext): ReactNode {
  const { placesSource, origin, isInRegion, now, distanceUnit } = context;
  const places = placesSource && (
    <SpeciesPlaces
      speciesCode={row.item.speciesCode}
      source={placesSource}
      origin={origin}
      isInRegion={isInRegion}
      now={now}
      distanceUnit={distanceUnit}
    />
  );
  return (
    <SightingRow
      key={row.item.speciesCode}
      row={row}
      isNotable={isNotable}
      now={now}
      distanceUnit={distanceUnit}
      places={places}
    />
  );
}

function regularPlacesSource(data: NearbyData): PlacesSource | null {
  return data.fetchSpeciesPlaces && { kind: 'fetched', fetchPlaces: data.fetchSpeciesPlaces };
}

const ORDER_LABELS: Record<SightingOrder, string> = {
  name: 'Name',
  place: 'Place',
  date: 'Date',
  distance: 'Distance',
};

interface SortPickerProps {
  readonly order: SightingOrder;
  readonly hasOrigin: boolean;
  readonly onChange: (order: SightingOrder) => void;
}

function SortPicker({ order, hasOrigin, onChange }: SortPickerProps) {
  const selectId = useId();
  const orders: readonly SightingOrder[] = hasOrigin
    ? ['name', 'place', 'date', 'distance']
    : ['name', 'place', 'date'];
  function onPick(value: string) {
    const picked = orders.find((option) => option === value);
    if (picked) onChange(picked);
  }

  return (
    <div className="birding-sort">
      <label htmlFor={selectId}>Sort</label>
      <select id={selectId} value={order} onChange={(event) => onPick(event.target.value)}>
        {orders.map((option) => (
          <option key={option} value={option}>
            {ORDER_LABELS[option]}
          </option>
        ))}
      </select>
    </div>
  );
}

/**
 * Notable sightings, then other recent sightings, each in the order picked, nearest first by default, or newest first
 * with no origin, with those in the region ahead of the rest.
 */
export function NearbyPanel({
  isInRegion,
  groupTitles,
  data,
  inat,
  live,
  origin,
  distanceUnit,
  backDays,
  onBackDaysChange,
  refreshMinutes,
  onFixKey,
  emptyActions,
  keyNeeded,
}: NearbyPanelProps) {
  const now = useMinuteClock();
  const backDaysName = useId();
  const sightings = useMemo(
    () => groupSightings(sortReports(data.regular, origin, isInRegion), sortReports(data.notable, origin, isInRegion)),
    [data.regular, data.notable, origin, isInRegion]
  );
  const ebirdCodes = useMemo(() => ebirdCodesByName([...data.regular, ...data.notable]), [data.regular, data.notable]);
  const inatSightings = inat?.sightings;
  const inatItems = useMemo(() => withSpeciesCodes(inatSightings ?? [], ebirdCodes), [inatSightings, ebirdCodes]);
  const choices = useMemo(() => withInatChoices(speciesChoices(sightings), inatItems), [sightings, inatItems]);
  const [chosenOrder, setChosenOrder] = useState<SightingOrder | null>(null);
  const order = sightingOrder(chosenOrder, origin !== null);
  const [picked, setPicked] = useState<SpeciesChoice | null>(null);
  if (picked && !choices.some((choice) => choice.speciesCode === picked.speciesCode)) setPicked(null);
  const shown = useMemo(
    () => sortSightings(onlySpecies(sightings, picked?.speciesCode ?? null), order),
    [sightings, picked, order]
  );
  const shownInat = useMemo(
    () => inatRows(inatItems, origin, isInRegion, order, picked?.speciesCode ?? null),
    [inatItems, origin, isInRegion, order, picked]
  );
  const refreshInat = inat?.refresh ?? null;
  const refreshSightings = data.refreshSightings;
  const notablePlaces: PlacesSource = { kind: 'notable', reports: data.notable };
  const regularPlaces = regularPlacesSource(data);
  const isOneCopy = refreshMinutes === null;
  const hasEbird = !keyNeeded;
  const isShown = isListShown(origin, data);
  // iNaturalist fails or loads apart from eBird, so its list shows whenever it has something to say.
  const isInatShown = inat !== null && (isShown || isInatListShown(inat));

  return (
    <section className="birding-panel birding-nearby" aria-label="Sightings">
      <div className="birding-nearby-head">
        {!isOneCopy && (
          <fieldset className="birding-day-chips">
            <legend>Days back</legend>
            <div>
              {BACK_DAY_CHOICES.map((days) => (
                <label key={days}>
                  <input
                    type="radio"
                    name={backDaysName}
                    checked={days === backDays}
                    onChange={() => onBackDaysChange(days)}
                  />
                  <span>{days}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {(isShown || isInatShown) && <SpeciesPicker choices={choices} picked={picked} onPick={setPicked} />}
        {(isShown || isInatShown) && <SortPicker order={order} hasOrigin={origin !== null} onChange={setChosenOrder} />}
        {hasEbird && refreshSightings && (
          <button
            type="button"
            onClick={() => {
              refreshSightings();
              refreshInat?.();
            }}
            disabled={data.isLoading}
          >
            Refresh sightings
          </button>
        )}
        {!hasEbird && refreshInat && (
          <button type="button" onClick={refreshInat} disabled={inat?.isLoading}>
            Refresh sightings
          </button>
        )}
      </div>
      <NearbyStatus data={data} live={live} origin={origin} onFixKey={onFixKey} />
      {keyNeeded}
      {hasEbird && isShown && (
        <>
          {shown.notable.length > 0 && (
            <>
              <h2>Notable sightings</h2>
              <RowGroups
                rows={shown.notable}
                titles={groupTitles}
                renderRow={(row) =>
                  renderSighting(row, true, { placesSource: notablePlaces, origin, isInRegion, now, distanceUnit })
                }
              />
            </>
          )}
          {!isRecentSightingsHidden(shown, picked !== null) && (
            <>
              <h2>Recent sightings</h2>
              {shown.regular.length === 0 && !data.isLoading && data.sightingsFetchedAt !== null && (
                <EmptyState text={noRecentSightingsText(shown)}>
                  {!isOneCopy && backDays < MAX_BACK_DAYS && (
                    <button type="button" onClick={() => onBackDaysChange(MAX_BACK_DAYS)}>
                      Show last {MAX_BACK_DAYS} days
                    </button>
                  )}
                  {emptyActions}
                </EmptyState>
              )}
              {isSightingsSkeletonShown(data) ? (
                <SkeletonRows />
              ) : (
                <RowGroups
                  rows={shown.regular}
                  titles={groupTitles}
                  renderRow={(row) =>
                    renderSighting(row, false, { placesSource: regularPlaces, origin, isInRegion, now, distanceUnit })
                  }
                />
              )}
            </>
          )}
        </>
      )}
      {hasEbird && (
        <EbirdCredit
          refreshMinutes={refreshMinutes}
          hasNoSignal={data.hasNoSignal}
          sightingsFetchedAt={data.sightingsFetchedAt}
        />
      )}
      {inat && isInatShown && (
        <InatSightings inat={inat} rows={shownInat} groupTitles={groupTitles} now={now} distanceUnit={distanceUnit} />
      )}
    </section>
  );
}

import { useMemo, useState, type ReactNode } from 'react';
import { DisclosureMarker } from './DisclosureMarker.tsx';
import type { DistanceUnit } from './distanceUnit.ts';
import { ebirdChecklistUrl, type EbirdObservation } from './ebird.ts';
import { EmptyState } from './EmptyState.tsx';
import { ListSearch } from './ListSearch.tsx';
import { speciesSearchKey, type LngLat, type RegionTest } from './nearby.ts';
import type { LiveLocation } from './locationTracking.ts';
import { HotspotRow } from './NearbyRows.tsx';
import { isHotspotsSkeletonShown, isListShown } from './nearbyProgress.ts';
import { EbirdCredit, NearbyStatus } from './NearbyStatus.tsx';
import type { RefreshMinutes } from './settings.ts';
import { SkeletonRows } from './SkeletonRows.tsx';
import { findHotspots, hotspotsToVisit } from './suggestions.ts';
import type { NearbyData } from './useNearbyData.ts';

interface SuggestionsPanelProps {
  /** Hotspots outside the region are left out; null to suggest every hotspot. */
  readonly isInRegion: RegionTest | null;
  readonly data: NearbyData;
  readonly live: LiveLocation;
  /** The point the rows are measured from, or null to show them unmeasured. */
  readonly origin: LngLat | null;
  readonly distanceUnit: DistanceUnit;
  readonly backDays: number;
  /** Null when the lists are one copy that is never refreshed, whose days back cannot change. */
  readonly refreshMinutes: RefreshMinutes | null;
  readonly onFixKey: () => void;
  /** The app's next steps for an empty Hotspots list. */
  readonly emptyActions?: ReactNode;
}

interface HotspotSpeciesProps {
  readonly species: readonly EbirdObservation[];
  readonly notableSpecies: ReadonlySet<string>;
}

function HotspotSpecies({ species, notableSpecies }: HotspotSpeciesProps) {
  if (species.length === 0) return <>No species reported here in that time</>;
  const byName = [...species].sort((a, b) => a.comName.localeCompare(b.comName));
  return (
    <details className="birding-hotspot-species birding-disclosure">
      <summary>
        <DisclosureMarker />
        {species.length} species reported here
      </summary>
      <ul>
        {byName.map((sighting) => (
          <li key={sighting.speciesCode}>
            <a href={ebirdChecklistUrl(sighting.subId)} target="_blank" rel="noreferrer">
              {sighting.comName}
            </a>
            {notableSpecies.has(sighting.speciesCode) && <span className="birding-nearby-notable">Notable</span>}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** Hotspots worth a stop, each with the species reported there, from the sightings and hotspots already loaded. */
export function SuggestionsPanel({
  isInRegion,
  data,
  live,
  origin,
  distanceUnit,
  backDays,
  refreshMinutes,
  onFixKey,
  emptyActions,
}: SuggestionsPanelProps) {
  const hotspots = useMemo(
    () => hotspotsToVisit(data.hotspots, [...data.regular, ...data.notable], origin, isInRegion),
    [data.hotspots, data.regular, data.notable, origin, isInRegion]
  );
  const notableSpecies = useMemo(() => new Set(data.notable.map((sighting) => sighting.speciesCode)), [data.notable]);
  const [search, setSearch] = useState('');
  const searchKey = speciesSearchKey(search);
  const shown = useMemo(() => findHotspots(hotspots, searchKey), [hotspots, searchKey]);
  const isOneCopy = refreshMinutes === null;
  const isShown = isListShown(origin, data);
  const isEmptyShown = shown.length === 0 && !data.isLoading && data.hotspotsFetchedAt !== null;

  return (
    <section className="birding-panel birding-nearby" aria-label="Hotspots">
      <div className="birding-nearby-head">
        <p className="birding-nearby-detail">
          From sightings in the last {backDays === 1 ? 'day' : `${backDays} days`}.
          {!isOneCopy && ' Change that on the Sightings tab.'}
        </p>
        {isShown && (
          <ListSearch
            label="Find a hotspot or species"
            matchingText="Hotspots matching"
            search={search}
            onSearchChange={setSearch}
          />
        )}
      </div>
      <NearbyStatus data={data} live={live} origin={origin} onFixKey={onFixKey} />
      {isShown && (
        <>
          <h2>Hotspots to visit</h2>
          {isEmptyShown && (
            <EmptyState text={searchKey ? `No hotspots matching "${search.trim()}".` : 'No eBird hotspots here.'}>
              {emptyActions}
            </EmptyState>
          )}
          {isHotspotsSkeletonShown(data) ? (
            <SkeletonRows />
          ) : (
            <ul className="birding-nearby-list">
              {shown.map(({ row, species }) => (
                <HotspotRow
                  key={row.item.locId}
                  row={row}
                  reason={<HotspotSpecies species={species} notableSpecies={notableSpecies} />}
                  distanceUnit={distanceUnit}
                />
              ))}
            </ul>
          )}
        </>
      )}
      <EbirdCredit
        refreshMinutes={refreshMinutes}
        hasNoSignal={data.hasNoSignal}
        sightingsFetchedAt={data.sightingsFetchedAt}
      />
    </section>
  );
}

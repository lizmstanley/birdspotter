import { useMemo } from 'react';
import type { DistanceUnit } from './distanceUnit.ts';
import { EmptyState } from './EmptyState.tsx';
import {
  INATURALIST_SITE_URL,
  INAT_PAGE_SIZE,
  inatCreditText,
  inatObservationUrl,
  inatReportText,
  type InatSighting,
} from './inaturalist.ts';
import { inatRows, withSpeciesCodes, type InatRowItem } from './inatSpecies.ts';
import { sightingOrder, type LngLat, type NearbyRow, type RegionTest } from './nearby.ts';
import { PlaceWhere } from './NearbyRows.tsx';
import { fetchedTimeText } from './noSignalText.ts';
import { RowGroups, type GroupTitles } from './RowGroups.tsx';
import { SkeletonRows } from './SkeletonRows.tsx';
import type { InatData } from './useInatSightings.ts';
import { useMinuteClock } from './useMinuteClock.ts';

const NO_EBIRD_CODES: ReadonlyMap<string, string> = new Map();

interface InatRowProps {
  readonly row: NearbyRow<InatSighting>;
  readonly now: Date;
  readonly distanceUnit: DistanceUnit;
}

/** A species' latest iNaturalist observation. The species links to the observation page. */
function InatRow({ row, now, distanceUnit }: InatRowProps) {
  const sighting = row.item;
  return (
    <li className="birding-nearby-row">
      <div className="birding-nearby-place">
        <a className="birding-nearby-checklist" href={inatObservationUrl(sighting.id)} target="_blank" rel="noreferrer">
          <strong>{sighting.comName}</strong>
        </a>
        <div className="birding-nearby-detail">{inatReportText(sighting, now)}</div>
        <div className="birding-nearby-detail">{inatCreditText(sighting)}</div>
      </div>
      <PlaceWhere row={row} placeName={sighting.locName || sighting.comName} distanceUnit={distanceUnit} />
    </li>
  );
}

/** @returns false while there is nothing to list: no search loading, and no sightings or failure held */
export function isInatListShown(inat: InatData): boolean {
  return inat.isLoading || inat.fetchedAt !== null || inat.error !== null || inat.hasNoSignal;
}

function noSignalText(fetchedAt: number | null): string {
  return fetchedAt === null
    ? 'No signal, and no iNaturalist sightings from the last 6 hours.'
    : `No signal. Showing iNaturalist sightings fetched at ${fetchedTimeText(fetchedAt)}.`;
}

interface InatSightingsProps {
  readonly inat: InatData;
  /** The rows to show, from `inatRows`. */
  readonly rows: readonly NearbyRow<InatRowItem>[];
  /** Null to list every sighting in one group. */
  readonly groupTitles: GroupTitles | null;
  readonly now: Date;
  readonly distanceUnit: DistanceUnit;
}

/** The iNaturalist list: its own status, its rows, and its credit, apart from eBird's so either can fail alone. */
export function InatSightings({ inat, rows, groupTitles, now, distanceUnit }: InatSightingsProps) {
  const isFirstLoad = inat.isLoading && inat.fetchedAt === null && inat.error === null && !inat.hasNoSignal;
  return (
    <>
      <h2>iNaturalist sightings</h2>
      {inat.error && (
        <p className="birding-nearby-error" role="alert">
          {inat.error}
        </p>
      )}
      {inat.hasNoSignal && <p role="status">{noSignalText(inat.fetchedAt)}</p>}
      {rows.length === 0 && !inat.isLoading && inat.fetchedAt !== null && (
        <EmptyState text="No iNaturalist sightings here in that time." />
      )}
      {isFirstLoad ? (
        <SkeletonRows />
      ) : (
        <RowGroups
          rows={rows}
          titles={groupTitles}
          renderRow={(row) => <InatRow key={row.item.id} row={row} now={now} distanceUnit={distanceUnit} />}
        />
      )}
      <p className="birding-nearby-credit">
        {inat.isCut && `Species from the latest ${INAT_PAGE_SIZE} observations. `}
        Data from{' '}
        <a href={INATURALIST_SITE_URL} target="_blank" rel="noreferrer">
          iNaturalist
        </a>
        .
      </p>
    </>
  );
}

interface InatPanelProps {
  readonly inat: InatData;
  readonly isInRegion: RegionTest | null;
  /** Null to list every sighting in one group. */
  readonly groupTitles: GroupTitles | null;
  /** The point the rows are measured from, or null to show them unmeasured, newest first. */
  readonly origin: LngLat | null;
  readonly distanceUnit: DistanceUnit;
}

/** The iNaturalist list on its own, for a Sightings tab with no eBird lists: nearest first, or newest first with no origin. */
export function InatPanel({ inat, isInRegion, groupTitles, origin, distanceUnit }: InatPanelProps) {
  const now = useMinuteClock();
  const rows = useMemo(
    () => inatRows(withSpeciesCodes(inat.sightings, NO_EBIRD_CODES), origin, isInRegion, sightingOrder(null, origin !== null), null),
    [inat.sightings, origin, isInRegion]
  );
  if (!isInatListShown(inat)) return null;
  return (
    <section className="birding-panel birding-nearby" aria-label="iNaturalist sightings">
      {inat.refresh && (
        <div className="birding-nearby-head">
          <button type="button" onClick={inat.refresh} disabled={inat.isLoading}>
            Refresh sightings
          </button>
        </div>
      )}
      <InatSightings inat={inat} rows={rows} groupTitles={groupTitles} now={now} distanceUnit={distanceUnit} />
    </section>
  );
}

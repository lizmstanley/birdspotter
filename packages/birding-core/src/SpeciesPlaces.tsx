import { useEffect, useState } from 'react';
import { describeError } from './describeError.ts';
import type { DistanceUnit } from './distanceUnit.ts';
import type { EbirdList, EbirdObservation } from './ebird.ts';
import { EbirdUnreachableError } from './errors.ts';
import { latestAtEachPlace, sortReports, type LngLat, type RegionTest } from './nearby.ts';
import { SpeciesPlaceRow } from './NearbyRows.tsx';
import { SkeletonRows } from './SkeletonRows.tsx';
import type { SpeciesPlacesFetcher } from './useNearbyData.ts';

/** Where a species's places come from: the notable reports held, or a fetch when the list is opened. */
export type PlacesSource =
  | { readonly kind: 'notable'; readonly reports: readonly EbirdObservation[] }
  | { readonly kind: 'fetched'; readonly fetchPlaces: SpeciesPlacesFetcher };

interface SpeciesPlacesProps {
  readonly speciesCode: string;
  readonly source: PlacesSource;
  /** The point the places are measured from, or null to show them unmeasured. */
  readonly origin: LngLat | null;
  readonly isInRegion: RegionTest | null;
  readonly now: Date;
  readonly distanceUnit: DistanceUnit;
}

interface PlacesProps {
  readonly reports: readonly EbirdObservation[];
  readonly origin: LngLat | null;
  readonly isInRegion: RegionTest | null;
  readonly now: Date;
  readonly distanceUnit: DistanceUnit;
}

type Fetched =
  | { readonly status: 'loaded'; readonly list: EbirdList<EbirdObservation> }
  | { readonly status: 'failed'; readonly error: unknown };

/** Every place a species was reported, nearest first, or newest first with no origin. A fetched source fetches when this mounts. */
export function SpeciesPlaces({ speciesCode, source, origin, isInRegion, now, distanceUnit }: SpeciesPlacesProps) {
  const places = { origin, isInRegion, now, distanceUnit };
  return (
    <div className="birding-species-places">
      {source.kind === 'notable' && (
        <Places reports={source.reports.filter((report) => report.speciesCode === speciesCode)} {...places} />
      )}
      {source.kind === 'fetched' && (
        <FetchedPlaces speciesCode={speciesCode} fetchPlaces={source.fetchPlaces} {...places} />
      )}
    </div>
  );
}

function FetchedPlaces({
  speciesCode,
  fetchPlaces,
  ...places
}: Omit<PlacesProps, 'reports'> & { readonly speciesCode: string; readonly fetchPlaces: SpeciesPlacesFetcher }) {
  const fetched = useFetchedPlaces(fetchPlaces, speciesCode);
  if (fetched === null) {
    return (
      <>
        <p className="birding-nearby-detail">Loading places…</p>
        <SkeletonRows />
      </>
    );
  }
  if (fetched.status === 'failed') {
    const text =
      fetched.error instanceof EbirdUnreachableError
        ? 'These places need a signal. None are saved for this species yet.'
        : describeError(fetched.error);
    return <p className="birding-nearby-detail">{text}</p>;
  }
  return (
    <>
      {fetched.list.isNoSignalCopy && <p className="birding-nearby-detail">No signal. These places were saved earlier.</p>}
      <Places reports={fetched.list.items} {...places} />
    </>
  );
}

/**
 * Fetches again each time the fetcher changes, keeping the last result on screen until the next one settles.
 * @returns null until the first fetch settles
 */
function useFetchedPlaces(fetchPlaces: SpeciesPlacesFetcher, speciesCode: string): Fetched | null {
  const [fetched, setFetched] = useState<Fetched | null>(null);
  useEffect(() => {
    let isCurrent = true;
    fetchPlaces(speciesCode).then(
      (list) => {
        if (isCurrent) setFetched({ status: 'loaded', list });
      },
      (error: unknown) => {
        if (isCurrent) setFetched({ status: 'failed', error });
      }
    );
    return () => {
      isCurrent = false;
    };
  }, [fetchPlaces, speciesCode]);
  return fetched;
}

function Places({ reports, origin, isInRegion, now, distanceUnit }: PlacesProps) {
  const rows = sortReports(latestAtEachPlace(reports), origin, isInRegion);
  if (rows.length === 0) return <p className="birding-nearby-detail">No places reported in that time.</p>;
  if (rows.length === 1) return <p className="birding-nearby-detail">Reported at only this place in that time.</p>;
  return (
    <ul className="birding-nearby-list">
      {rows.map((row) => (
        <SpeciesPlaceRow key={row.item.locId} row={row} now={now} distanceUnit={distanceUnit} />
      ))}
    </ul>
  );
}

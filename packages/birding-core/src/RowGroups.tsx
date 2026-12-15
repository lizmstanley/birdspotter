import type { ReactNode } from 'react';
import type { NearbyRow, Place } from './nearby.ts';

/** Headings for the places in the region and the rest. */
export interface GroupTitles {
  readonly inRegion: string;
  readonly elsewhere: string;
}

interface RowGroupsProps<T extends Place> {
  readonly rows: readonly NearbyRow<T>[];
  readonly titles: GroupTitles | null;
  readonly renderRow: (row: NearbyRow<T>) => ReactNode;
}

export function RowGroups<T extends Place>({ rows, titles, renderRow }: RowGroupsProps<T>) {
  if (!titles) return <ul className="birding-nearby-list">{rows.map(renderRow)}</ul>;
  const inRegion = rows.filter((row) => row.isInRegion);
  const elsewhere = rows.filter((row) => !row.isInRegion);
  return (
    <>
      {inRegion.length > 0 && <h3>{titles.inRegion}</h3>}
      <ul className="birding-nearby-list">{inRegion.map(renderRow)}</ul>
      {elsewhere.length > 0 && <h3>{titles.elsewhere}</h3>}
      <ul className="birding-nearby-list">{elsewhere.map(renderRow)}</ul>
    </>
  );
}

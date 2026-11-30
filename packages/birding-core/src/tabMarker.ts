import type { CSSProperties } from 'react';

class TabMarkerError extends Error {
  readonly index: number;
  readonly count: number;

  constructor(index: number, count: number) {
    super(`tabMarker: tab ${index} is not one of ${count} tabs`);
    this.name = 'TabMarkerError';
    this.index = index;
    this.count = count;
  }
}

/**
 * @param index the open tab's place in the row, from 0.
 * @param count how many tabs the row shows.
 * @returns the `.birding-tabs` style that puts the marker under the open tab.
 * @throws TabMarkerError when the index is not a tab in the row.
 */
export function tabMarkerStyle(index: number, count: number): CSSProperties {
  if (!Number.isInteger(index) || index < 0 || index >= count) throw new TabMarkerError(index, count);
  return { '--birding-tab-index': index, '--birding-tab-count': count } as CSSProperties;
}

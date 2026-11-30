/** How the screen splits between the map and the lists. */
export type MapLayout = 'split' | 'map' | 'list';

/** The side a full-window button gives the whole window to. */
export type FullSide = Exclude<MapLayout, 'split'>;

/** @returns the layout after tapping the full-window button for `side`: that side alone, or back to split */
export function toggledLayout(layout: MapLayout, side: FullSide): MapLayout {
  return layout === side ? 'split' : side;
}

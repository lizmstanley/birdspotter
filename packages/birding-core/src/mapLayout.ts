/** How the screen splits between the map and the lists. */
export type MapLayout = 'split' | 'map' | 'list';

/** The side a full-window button gives the whole window to. */
export type FullSide = Exclude<MapLayout, 'split'>;

/** @returns the layout after tapping the full-window button for `side`: that side alone, or back to split */
export function toggledLayout(layout: MapLayout, side: FullSide): MapLayout {
  return layout === side ? 'split' : side;
}

export interface LayoutButtonLook {
  /** The way the edge between the map and the lists moves on a tap. */
  readonly direction: 'up' | 'down';
  readonly label: string;
}

/** @returns how the button for `side` looks in `layout`: the map's sits at its bottom edge, the lists' at their top */
export function layoutButtonLook(layout: MapLayout, side: FullSide): LayoutButtonLook {
  if (side === 'map') {
    return layout === 'map' ? { direction: 'up', label: 'Show the lists' } : { direction: 'down', label: 'Map only' };
  }
  return layout === 'list' ? { direction: 'down', label: 'Show the map' } : { direction: 'up', label: 'Lists only' };
}

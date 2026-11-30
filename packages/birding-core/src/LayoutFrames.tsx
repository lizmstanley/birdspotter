import type { ReactNode } from 'react';
import { toggledLayout, type FullSide, type MapLayout } from './mapLayout.ts';
import type { MapLook } from './settings.ts';

interface FrameProps {
  readonly layout: MapLayout;
  readonly onLayoutChange: (layout: MapLayout) => void;
  readonly children: ReactNode;
}

const FULL_SIDE_TEXT: Readonly<Record<FullSide, string>> = { map: 'Full map', list: 'Full list' };

function FullSideButton({ side, layout, onLayoutChange }: Omit<FrameProps, 'children'> & { readonly side: FullSide }) {
  return (
    <button
      type="button"
      className={side === 'map' ? 'birding-full-side birding-full-map birding-on-map' : 'birding-full-side birding-full-list'}
      aria-pressed={layout === side}
      onClick={() => onLayoutChange(toggledLayout(layout, side))}
    >
      {FULL_SIDE_TEXT[side]}
    </button>
  );
}

interface MapFrameProps extends FrameProps {
  readonly look: MapLook;
}

/**
 * The map and what sits on it, with its full-window button. Hidden in list only, never removed, so the map keeps
 * its view, layers, and location control. A button an app puts on the map takes the class `birding-on-map`, so it
 * follows the map look.
 */
export function MapFrame({ layout, onLayoutChange, look, children }: MapFrameProps) {
  return (
    <div className="birding-map-frame" data-map-look={look} hidden={layout === 'list'}>
      {children}
      <FullSideButton side="map" layout={layout} onLayoutChange={onLayoutChange} />
    </div>
  );
}

interface ListsFrameProps extends FrameProps {
  readonly tabs: ReactNode;
}

/** The tabs with the lists' full-window button beside them, then the open panel. Hidden in map only. */
export function ListsFrame({ layout, onLayoutChange, tabs, children }: ListsFrameProps) {
  return (
    <div className={layout === 'list' ? 'birding-lists birding-lists-full' : 'birding-lists'} hidden={layout === 'map'}>
      <div className="birding-lists-head">
        {tabs}
        <FullSideButton side="list" layout={layout} onLayoutChange={onLayoutChange} />
      </div>
      {children}
    </div>
  );
}

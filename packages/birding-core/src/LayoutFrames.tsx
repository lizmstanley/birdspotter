import type { ReactNode } from 'react';
import { Chevron } from './Chevron.tsx';
import { layoutButtonLook, toggledLayout, type FullSide, type MapLayout } from './mapLayout.ts';
import type { MapLook } from './settings.ts';

interface FrameProps {
  readonly layout: MapLayout;
  readonly onLayoutChange: (layout: MapLayout) => void;
  readonly children: ReactNode;
}

function LayoutButton({ side, layout, onLayoutChange }: Omit<FrameProps, 'children'> & { readonly side: FullSide }) {
  const { direction, label } = layoutButtonLook(layout, side);
  return (
    <button
      type="button"
      className={side === 'map' ? 'birding-layout-button birding-map-edge birding-on-map' : 'birding-layout-button'}
      aria-label={label}
      title={label}
      onClick={() => onLayoutChange(toggledLayout(layout, side))}
    >
      <Chevron direction={direction} />
    </button>
  );
}

interface MapFrameProps extends FrameProps {
  readonly look: MapLook;
}

/**
 * The map and what sits on it, with its layout chevron at the bottom edge. Hidden in list only, never removed, so
 * the map keeps its view, layers, and location control. A button an app puts on the map takes the class
 * `birding-on-map`, so it follows the map look.
 */
export function MapFrame({ layout, onLayoutChange, look, children }: MapFrameProps) {
  return (
    <div className="birding-map-frame" data-map-look={look} hidden={layout === 'list'}>
      {children}
      <LayoutButton side="map" layout={layout} onLayoutChange={onLayoutChange} />
    </div>
  );
}

interface ListsFrameProps extends FrameProps {
  readonly tabs: ReactNode;
}

/** The tabs with the lists' layout chevron beside them, then the open panel. Hidden in map only. */
export function ListsFrame({ layout, onLayoutChange, tabs, children }: ListsFrameProps) {
  return (
    <div className={layout === 'list' ? 'birding-lists birding-lists-full' : 'birding-lists'} hidden={layout === 'map'}>
      <div className="birding-lists-head">
        {tabs}
        <LayoutButton side="list" layout={layout} onLayoutChange={onLayoutChange} />
      </div>
      {children}
    </div>
  );
}

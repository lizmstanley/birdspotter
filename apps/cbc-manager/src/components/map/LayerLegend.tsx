import { EBIRD_SITE_URL } from '@birdspotter/birding-core/ebird.ts';
import { BINOCULARS_SVG, BIRD_SVG } from './mapIcons.ts';

interface LayerToggle {
  readonly isShown: boolean;
  readonly toggle: () => void;
}

interface LayerLegendProps {
  readonly hotspotCount: number;
  readonly sightingCount: number;
  readonly notableSightingCount: number;
  /** The saved circle's own layers. Absent on a map that shows no saved circle. */
  readonly savedCircle?: {
    readonly areaCount: number;
    readonly circle: LayerToggle;
    readonly areas: LayerToggle;
  };
  readonly hotspots: LayerToggle;
  readonly sightings: LayerToggle;
  readonly notableSightings: LayerToggle;
}

function toggleClass({ isShown }: LayerToggle): string {
  return `legend-item legend-toggle${isShown ? '' : ' is-off'}`;
}

export function LayerLegend({
  hotspotCount,
  sightingCount,
  notableSightingCount,
  savedCircle,
  hotspots,
  sightings,
  notableSightings,
}: LayerLegendProps) {
  return (
    <div className="map-legend" role="group" aria-label="Show or hide map layers">
      {savedCircle && (
        <>
          <button
            type="button"
            className={toggleClass(savedCircle.circle)}
            aria-pressed={savedCircle.circle.isShown}
            title="Show or hide the 15-mile circle and its center pin"
            onClick={savedCircle.circle.toggle}
          >
            <span className="legend-dot dot-center" /> Circle &amp; Center
          </button>
          <button
            type="button"
            className={toggleClass(savedCircle.areas)}
            aria-pressed={savedCircle.areas.isShown}
            title="Show or hide your imported area outlines and places"
            onClick={savedCircle.areas.toggle}
          >
            <span className="legend-dot dot-area" /> Imported Areas ({savedCircle.areaCount})
          </button>
        </>
      )}
      <button
        type="button"
        className={toggleClass(hotspots)}
        aria-pressed={hotspots.isShown}
        title="Show or hide eBird hotspots"
        onClick={hotspots.toggle}
      >
        <span className="legend-icon marker-hotspot" dangerouslySetInnerHTML={{ __html: BINOCULARS_SVG }} />
        eBird Hotspot ({hotspotCount})
      </button>
      <button
        type="button"
        className={toggleClass(notableSightings)}
        aria-pressed={notableSightings.isShown}
        title="Show or hide notable eBird sightings, the reports eBird marks as rare or out of season"
        onClick={notableSightings.toggle}
      >
        <span className="legend-icon marker-notable" dangerouslySetInnerHTML={{ __html: BIRD_SVG }} />
        Notable Sighting ({notableSightingCount})
      </button>
      <button
        type="button"
        className={toggleClass(sightings)}
        aria-pressed={sightings.isShown}
        title="Show or hide recent eBird sightings"
        onClick={sightings.toggle}
      >
        <span className="legend-icon marker-sighting" dangerouslySetInnerHTML={{ __html: BIRD_SVG }} />
        Recent Sighting ({sightingCount})
      </button>
      <span className="legend-item">
        Bird data:
        <a href={EBIRD_SITE_URL} target="_blank" rel="noreferrer">
          eBird.org
        </a>
      </span>
    </div>
  );
}

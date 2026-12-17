import { EBIRD_SITE_URL } from '@birdspotter/birding-core/ebird.ts';
import { INATURALIST_SITE_URL } from '@birdspotter/birding-core/inaturalist.ts';
import { BINOCULARS_SVG, BIRD_SVG } from './mapIcons.ts';

interface LayerToggle {
  readonly isShown: boolean;
  readonly toggle: () => void;
}

interface LayerLegendProps {
  readonly hotspotCount: number;
  readonly sightingCount: number;
  readonly notableSightingCount: number;
  readonly inatSightingCount: number;
  /** The saved circle's own layers. Absent on a map that shows no saved circle. */
  readonly savedCircle?: {
    readonly areaCount: number;
    readonly circle: LayerToggle;
    readonly areas: LayerToggle;
  };
  /** Nearby existing Audubon circles. Shown on the Circle Scout map. */
  readonly nearbyCircles?: {
    readonly status: 'loading' | 'ready' | 'error';
    readonly count: number;
    readonly overlapCount: number;
    readonly hasTarget: boolean;
    readonly toggle: LayerToggle;
  };
  readonly hotspots: LayerToggle;
  readonly sightings: LayerToggle;
  readonly notableSightings: LayerToggle;
  readonly inatSightings: LayerToggle;
}

function nearbyCirclesLegendText(status: 'loading' | 'ready' | 'error', count: number): string {
  if (status === 'loading') return 'Audubon Circles (...)';
  if (status === 'error') return 'Audubon Circles (unavailable)';
  return `Audubon Circles (${count})`;
}

function toggleClass({ isShown }: LayerToggle): string {
  return `legend-item legend-toggle${isShown ? '' : ' is-off'}`;
}

export function LayerLegend({
  hotspotCount,
  sightingCount,
  notableSightingCount,
  inatSightingCount,
  savedCircle,
  nearbyCircles,
  hotspots,
  sightings,
  notableSightings,
  inatSightings,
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
      {nearbyCircles && (
        <>
          <button
            type="button"
            className={toggleClass(nearbyCircles.toggle)}
            aria-pressed={nearbyCircles.toggle.isShown}
            title="Show or hide nearby existing Audubon CBC circles"
            onClick={nearbyCircles.toggle.toggle}
          >
            <span className="legend-dot dot-nearby-circle" />{' '}
            {nearbyCirclesLegendText(nearbyCircles.status, nearbyCircles.count)}
          </button>
          {nearbyCircles.hasTarget && nearbyCircles.toggle.isShown && nearbyCircles.status === 'ready' && (
            <span
              className="legend-item"
              title="Existing Audubon circles whose center is under 15 miles from the scouting center"
            >
              <span className="legend-dot dot-nearby-overlap" /> Overlaps ({nearbyCircles.overlapCount})
            </span>
          )}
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
      <button
        type="button"
        className={toggleClass(inatSightings)}
        aria-pressed={inatSightings.isShown}
        title="Show or hide recent research-grade iNaturalist sightings, the latest of each species"
        onClick={inatSightings.toggle}
      >
        <span className="legend-icon marker-inat" dangerouslySetInnerHTML={{ __html: BIRD_SVG }} />
        iNaturalist Sighting ({inatSightingCount})
      </button>
      <span className="legend-item">
        Data from
        <a href={EBIRD_SITE_URL} target="_blank" rel="noreferrer">
          eBird.org
        </a>
        and
        <a href={INATURALIST_SITE_URL} target="_blank" rel="noreferrer">
          iNaturalist
        </a>
      </span>
    </div>
  );
}

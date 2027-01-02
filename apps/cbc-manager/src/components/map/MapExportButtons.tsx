import { downloadMapGeoJson } from './geoJsonExport.ts';
import { downloadMapGpx } from './gpxExport.ts';
import { downloadMapKml, type MapKmlInput } from './kmlExport.ts';

interface MapExportButtonsProps {
  readonly circleCode: string;
  /** What the map shows now. Null when it shows no circle yet. */
  readonly map: MapKmlInput | null;
}

export function MapExportButtons({ circleCode, map }: MapExportButtonsProps) {
  const shapes = map && (map.circle || map.areas.length > 0 || map.places.length > 0) ? map : null;
  return (
    <div className="toolbar-group" role="group" aria-label="Export">
      <button
        type="button"
        disabled={!map}
        title="Download the layers turned on below, with eBird hotspots and sightings, for Google Earth or My Maps"
        onClick={() => map && downloadMapKml(circleCode, map)}
      >
        Export KML
      </button>
      <button
        type="button"
        disabled={!shapes}
        title="Download the circle and any areas and places shown, for onX Hunt or a GPS. Outlines become tracks."
        onClick={() => shapes && downloadMapGpx(circleCode, shapes)}
      >
        Export GPX
      </button>
      <button
        type="button"
        disabled={!shapes}
        title="Download the circle and any areas and places shown, for mapping software such as QGIS"
        onClick={() => shapes && downloadMapGeoJson(circleCode, shapes)}
      >
        Export GeoJSON
      </button>
    </div>
  );
}

import type { GeoJsonGeometry } from '../../services/kmlParser.ts';

export interface AreaBoundaryItem {
  code: string;
  label?: string | null;
  boundary_geojson: GeoJsonGeometry;
}

export interface CircleOrigin {
  readonly code: string;
  readonly lat: number;
  readonly lng: number;
}

export interface ScoutTarget {
  code: string;
  name: string;
  state?: string;
  lat: number;
  lng: number;
  /** A spot clicked on the map, not a real place, so it is never saved to My Circles. */
  isClickedOnMap?: boolean;
  countDate?: string;
  audubonUrl?: string;
  /** Listed Audubon circle where scouting began, so initial self-overlap is suppressed until dragged away. */
  audubonOrigin?: CircleOrigin;
}

export interface ScoutedCircleDraft {
  code: string;
  name: string;
  state_province?: string | null;
  center_lat: number;
  center_lng: number;
  radius_miles?: number;
  count_date?: string | null;
  audubon_url?: string | null;
}

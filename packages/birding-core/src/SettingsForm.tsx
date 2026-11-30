import type { ReactNode } from 'react';
import { DISTANCE_UNITS } from './distanceUnit.ts';
import {
  MAP_LOOKS,
  RADIUS_CHOICES,
  radiusText,
  REFRESH_MINUTE_CHOICES,
  refreshIntervalText,
  withDistanceUnit,
  type BirdingSettings,
  type MapLook,
} from './settings.ts';

interface SettingsFormProps {
  readonly appName: string;
  readonly settings: BirdingSettings;
  /** False when the browser blocked saving the last change. */
  readonly isSaved: boolean;
  /** Shows the search radius, for an app that searches around the person with no area of its own. */
  readonly isRadiusShown: boolean;
  readonly onChange: (settings: BirdingSettings) => void;
  /** An app's own settings, after the shared ones. */
  readonly children?: ReactNode;
}

const UNIT_LABELS = { mi: 'Miles', km: 'Kilometers' } as const;
const MAP_LOOK_LABELS: Readonly<Record<MapLook, string>> = { light: 'Light', dark: 'Dark', system: 'Match phone' };

export function SettingsForm({ appName, settings, isSaved, isRadiusShown, onChange, children }: SettingsFormProps) {
  const radiusChoices = RADIUS_CHOICES[settings.distanceUnit];

  function pickRefresh(value: string): void {
    const refreshMinutes = REFRESH_MINUTE_CHOICES.find((choice) => String(choice) === value);
    if (refreshMinutes !== undefined) onChange({ ...settings, refreshMinutes });
  }

  function pickUnit(value: string): void {
    const distanceUnit = DISTANCE_UNITS.find((unit) => unit === value);
    if (distanceUnit !== undefined) onChange(withDistanceUnit(settings, distanceUnit));
  }

  function pickMapLook(value: string): void {
    const mapLook = MAP_LOOKS.find((look) => look === value);
    if (mapLook !== undefined) onChange({ ...settings, mapLook });
  }

  function pickRadius(value: string): void {
    const radius = radiusChoices.find((choice) => String(choice) === value);
    if (radius !== undefined) onChange({ ...settings, radius });
  }

  return (
    <div className="birding-settings">
      <label htmlFor="birding-refresh">Check eBird for new sightings</label>
      <select id="birding-refresh" value={settings.refreshMinutes} onChange={(event) => pickRefresh(event.target.value)}>
        {REFRESH_MINUTE_CHOICES.map((minutes) => (
          <option key={minutes} value={minutes}>
            {refreshIntervalText(minutes)}
          </option>
        ))}
      </select>
      <p>Checking less often uses less data and battery.</p>
      <label htmlFor="birding-unit">Show distances in</label>
      <select id="birding-unit" value={settings.distanceUnit} onChange={(event) => pickUnit(event.target.value)}>
        {DISTANCE_UNITS.map((unit) => (
          <option key={unit} value={unit}>
            {UNIT_LABELS[unit]}
          </option>
        ))}
      </select>
      <label htmlFor="birding-map-look">Map look</label>
      <select id="birding-map-look" value={settings.mapLook} onChange={(event) => pickMapLook(event.target.value)}>
        {MAP_LOOKS.map((look) => (
          <option key={look} value={look}>
            {MAP_LOOK_LABELS[look]}
          </option>
        ))}
      </select>
      <p>Match phone turns the map dark when the phone is set to dark.</p>
      {isRadiusShown && (
        <>
          <label htmlFor="birding-radius">Search radius</label>
          <select id="birding-radius" value={settings.radius} onChange={(event) => pickRadius(event.target.value)}>
            {radiusChoices.map((radius) => (
              <option key={radius} value={radius}>
                {radiusText(radius, settings.distanceUnit)}
              </option>
            ))}
          </select>
          <p>A wider search lists more places and uses more data.</p>
        </>
      )}
      {children}
      {!isSaved && (
        <p className="birding-settings-error" role="alert">
          Your browser blocked saving settings. They work until you close {appName}.
        </p>
      )}
    </div>
  );
}

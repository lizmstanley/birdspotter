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

interface SettingGroupProps {
  /** The id of the control in `children`, which the label names. */
  readonly id: string;
  readonly label: string;
  readonly help?: ReactNode;
  readonly children: ReactNode;
}

/** One setting: its label, its control, and its help text, spaced apart from the next setting. */
export function SettingGroup({ id, label, help, children }: SettingGroupProps) {
  return (
    <div className="birding-setting">
      <label htmlFor={id}>{label}</label>
      {children}
      {help && <p>{help}</p>}
    </div>
  );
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
      <SettingGroup
        id="birding-refresh"
        label="Check eBird for new sightings"
        help="Checking less often uses less data and battery. iNaturalist sightings follow this too."
      >
        <select
          id="birding-refresh"
          value={settings.refreshMinutes}
          onChange={(event) => pickRefresh(event.target.value)}
        >
          {REFRESH_MINUTE_CHOICES.map((minutes) => (
            <option key={minutes} value={minutes}>
              {refreshIntervalText(minutes)}
            </option>
          ))}
        </select>
      </SettingGroup>
      <SettingGroup id="birding-unit" label="Show distances in">
        <select id="birding-unit" value={settings.distanceUnit} onChange={(event) => pickUnit(event.target.value)}>
          {DISTANCE_UNITS.map((unit) => (
            <option key={unit} value={unit}>
              {UNIT_LABELS[unit]}
            </option>
          ))}
        </select>
      </SettingGroup>
      <SettingGroup
        id="birding-map-look"
        label="Map look"
        help="Match phone turns the map dark when the phone is set to dark."
      >
        <select id="birding-map-look" value={settings.mapLook} onChange={(event) => pickMapLook(event.target.value)}>
          {MAP_LOOKS.map((look) => (
            <option key={look} value={look}>
              {MAP_LOOK_LABELS[look]}
            </option>
          ))}
        </select>
      </SettingGroup>
      {isRadiusShown && (
        <SettingGroup
          id="birding-radius"
          label="Search radius"
          help="A wider search lists more places and uses more data."
        >
          <select id="birding-radius" value={settings.radius} onChange={(event) => pickRadius(event.target.value)}>
            {radiusChoices.map((radius) => (
              <option key={radius} value={radius}>
                {radiusText(radius, settings.distanceUnit)}
              </option>
            ))}
          </select>
        </SettingGroup>
      )}
      <SettingGroup
        id="birding-inat-shown"
        label="iNaturalist sightings"
        help={`Research-grade bird observations from iNaturalist, in the Sightings list and on the map. Hiding them stops ${appName} from asking iNaturalist.`}
      >
        <select
          id="birding-inat-shown"
          value={settings.isInatShown ? 'show' : 'hide'}
          onChange={(event) => onChange({ ...settings, isInatShown: event.target.value === 'show' })}
        >
          <option value="show">Show</option>
          <option value="hide">Hide</option>
        </select>
      </SettingGroup>
      {children}
      {!isSaved && (
        <p className="birding-settings-error" role="alert">
          Your browser blocked saving settings. They work until you close {appName}.
        </p>
      )}
    </div>
  );
}

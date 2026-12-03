import { SettingGroup } from '@birdspotter/birding-core/SettingsForm.tsx';

interface ShowOnMapSettingProps {
  readonly id: string;
  readonly label: string;
  readonly help: string;
  readonly isShown: boolean;
  readonly onChange: (isShown: boolean) => void;
}

const SHOW = 'show';
const HIDE = 'hide';
const ROUTE_HELP =
  'Hiding it saves battery. Your count still records its hours and distance, and the whole route shows again ' +
  'when you pick Show. The route shows only while effort tracking is on.';
const LOCATION_HELP =
  'Hiding it saves battery. The dot goes away, the map stops moving to follow you, and the location button shows ' +
  'only while location is off or lost. ' +
  'Your count still records, the line above the map still says where you are, and the edge buzz or beep still works.';

function ShowOnMapSetting({ id, label, help, isShown, onChange }: ShowOnMapSettingProps) {
  return (
    <SettingGroup id={id} label={label} help={help}>
      <select id={id} value={isShown ? SHOW : HIDE} onChange={(event) => onChange(event.target.value === SHOW)}>
        <option value={SHOW}>Show</option>
        <option value={HIDE}>Hide</option>
      </select>
    </SettingGroup>
  );
}

interface MapShowSettingsProps {
  readonly isRouteShown: boolean;
  readonly isLocationShown: boolean;
  readonly onChange: (next: { readonly isRouteShown: boolean; readonly isLocationShown: boolean }) => void;
}

export function MapShowSettings({ isRouteShown, isLocationShown, onChange }: MapShowSettingsProps) {
  return (
    <>
      <ShowOnMapSetting
        id="scout-route-shown"
        label="Your route on the map"
        help={ROUTE_HELP}
        isShown={isRouteShown}
        onChange={(isShown) => onChange({ isRouteShown: isShown, isLocationShown })}
      />
      <ShowOnMapSetting
        id="scout-location-shown"
        label="Your location on the map"
        help={LOCATION_HELP}
        isShown={isLocationShown}
        onChange={(isShown) => onChange({ isRouteShown, isLocationShown: isShown })}
      />
    </>
  );
}

import { SettingGroup } from '@birdspotter/birding-core/SettingsForm.tsx';

interface EffortTrackingSettingProps {
  readonly isOn: boolean;
  readonly onChange: (isOn: boolean) => void;
}

const ON = 'on';
const OFF = 'off';
const HELP =
  "Records and shares your party's hours and distance. It is still being tested, so please use it, and also keep " +
  'a backup, such as an eBird checklist with tracking on or notes on paper. Off hides the count bar and pauses a ' +
  'running count; turn it back on to resume or share it.';

export function EffortTrackingSetting({ isOn, onChange }: EffortTrackingSettingProps) {
  return (
    <SettingGroup id="scout-effort-tracking" label="Effort tracking (experimental)" help={HELP}>
      <select
        id="scout-effort-tracking"
        value={isOn ? ON : OFF}
        onChange={(event) => onChange(event.target.value === ON)}
      >
        <option value={ON}>On</option>
        <option value={OFF}>Off</option>
      </select>
    </SettingGroup>
  );
}

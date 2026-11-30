import { SettingGroup } from '@birdspotter/birding-core/SettingsForm.tsx';

interface EdgeCueSettingProps {
  readonly isOn: boolean;
  readonly onChange: (isOn: boolean) => void;
}

const ON = 'on';
const OFF = 'off';
const HELP =
  'One buzz or beep when you walk in toward your area, two when you walk out of it or out of the circle. ' +
  'An iPhone beeps instead of buzzing, and not with its ringer on silent.';

export function EdgeCueSetting({ isOn, onChange }: EdgeCueSettingProps) {
  return (
    <SettingGroup id="scout-edge-cue" label="When you cross your area's edge" help={HELP}>
      <select id="scout-edge-cue" value={isOn ? ON : OFF} onChange={(event) => onChange(event.target.value === ON)}>
        <option value={ON}>Buzz or beep</option>
        <option value={OFF}>Do nothing</option>
      </select>
    </SettingGroup>
  );
}

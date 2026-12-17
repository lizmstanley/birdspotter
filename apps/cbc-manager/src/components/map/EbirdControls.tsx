interface EbirdControlsProps {
  readonly hasKey: boolean;
  readonly backDays: number;
  readonly isBusy: boolean;
  readonly onBackDaysChange: (days: number) => void;
  readonly onLoad: () => void;
}

const LOAD_TITLE = 'Ask eBird for hotspots and recent sightings, and iNaturalist for recent sightings, inside the circle';
const NO_KEY_LOAD_TITLE =
  'Ask iNaturalist for recent sightings inside the circle. Add your free eBird key on the Help & API Keys tab for hotspots and eBird sightings.';

export function EbirdControls({ hasKey, backDays, isBusy, onBackDaysChange, onLoad }: EbirdControlsProps) {
  return (
    <div className="toolbar-group" role="group" aria-label="Sightings">
      <span className="toolbar-label">Sightings</span>
      <select
        value={backDays}
        title="How far back to look for recent sightings"
        onChange={(e) => onBackDaysChange(Number(e.target.value))}
      >
        <option value={3}>Last 3 days</option>
        <option value={7}>Last 7 days</option>
        <option value={14}>Last 14 days</option>
        <option value={30}>Last 30 days</option>
      </select>
      <button className="btn-primary" disabled={isBusy} title={hasKey ? LOAD_TITLE : NO_KEY_LOAD_TITLE} onClick={onLoad}>
        {isBusy ? 'Fetching sightings...' : 'Load Hotspots & Sightings'}
      </button>
    </div>
  );
}

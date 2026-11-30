import { useMemo, useState } from 'react';
import type { AreaOption, Party } from '../db/pgliteDb';
import { isoDay } from '../services/countDay';
import { clockTime } from '../services/partyForm';
import { partyFromPaste, readPastedParty, type PastedParty } from '../services/pastedParty';

interface Props {
  /** Counted and not counted, so a party can go into any of the circle's areas */
  areas: AreaOption[];
  /** Newest first */
  seasons: number[];
  onSave: (season: number, party: Party) => Promise<boolean>;
}

function amount(value: number): string {
  return value.toFixed(2);
}

function when(party: Pick<PastedParty, 'startTime' | 'stopTime'>): string {
  return `${isoDay(new Date(party.startTime))}, ${clockTime(party.startTime)} to ${clockTime(party.stopTime)}`;
}

/** Reads a party from a pasted CBC Scout message and saves it after the compiler checks it. */
export function PastePartyCard({ areas, seasons, onSave }: Props) {
  const [text, setText] = useState('');
  const areaCodes = useMemo(() => areas.map((a) => a.code), [areas]);
  const read = useMemo(
    () => (text.trim() === '' ? null : readPastedParty(text, areaCodes, seasons)),
    [text, areaCodes, seasons]
  );

  return (
    <div className="card">
      <h2>Add Party From CBC Scout</h2>
      <p className="muted">
        Paste the whole message a party sent with <strong>Share totals</strong> in CBC Scout. Check what it says, then
        save it. Each paste adds a party, so if a party sent its totals twice, remove the older copy.
      </p>
      <textarea
        className="paste-party-text"
        aria-label="CBC Scout message"
        rows={4}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Christmas Bird Count party effort ... Miles by foot: ..."
      />
      {read?.status === 'failed' && (
        <div className="error-box" role="alert">
          {read.message}
        </div>
      )}
      {read?.status === 'read' && (
        <PastedPartyPreview
          key={text}
          party={read.party}
          matchedArea={read.areaCode}
          datedSeason={read.season}
          areas={areas}
          seasons={seasons}
          onSave={async (season, party) => {
            if (await onSave(season, party)) setText('');
          }}
          onCancel={() => setText('')}
        />
      )}
    </div>
  );
}

interface PreviewProps {
  party: PastedParty;
  matchedArea: string | null;
  datedSeason: number | null;
  areas: AreaOption[];
  seasons: number[];
  onSave: (season: number, party: Party) => Promise<void>;
  onCancel: () => void;
}

function PastedPartyPreview({ party, matchedArea, datedSeason, areas, seasons, onSave, onCancel }: PreviewProps) {
  const [pickedArea, setPickedArea] = useState('');
  const [pickedSeason, setPickedSeason] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [partyId] = useState(() => crypto.randomUUID());

  const areaCode = matchedArea ?? pickedArea;
  const season = datedSeason ?? (pickedSeason === '' ? null : Number(pickedSeason));
  const canSave = !isSaving && areaCode !== '' && season !== null;

  async function save() {
    if (!canSave || season === null) return;
    setIsSaving(true);
    await onSave(season, partyFromPaste(party, partyId, areaCode));
    setIsSaving(false);
  }

  return (
    <div className="party-form">
      <h3>Party Read From the Message</h3>
      <dl className="paste-party-values">
        {party.areaName && (
          <>
            <dt>Sent for</dt>
            <dd>{party.areaName}</dd>
          </>
        )}
        <dt>Date</dt>
        <dd>{when(party)}</dd>
        <dt>Participants</dt>
        <dd>{party.participants}</dd>
        <dt>Hours</dt>
        <dd>
          {amount(party.carHours)} by car, {amount(party.footHours)} on foot, {amount(party.feederHours)} feeder
        </dd>
        <dt>Miles</dt>
        <dd>
          {amount(party.carMiles)} by car, {amount(party.footMiles)} on foot
        </dd>
        <dt>Area</dt>
        <dd>{matchedArea ?? <AreaPicker party={party} areas={areas} value={pickedArea} onChange={setPickedArea} />}</dd>
        <dt>Season</dt>
        <dd>
          {datedSeason ?? <SeasonPicker seasons={seasons} value={pickedSeason} onChange={setPickedSeason} />}
        </dd>
      </dl>
      <div className="row-actions">
        <button type="button" className="btn-primary" disabled={!canSave} onClick={() => void save()}>
          Save Party
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function AreaPicker({
  party,
  areas,
  value,
  onChange,
}: {
  party: PastedParty;
  areas: AreaOption[];
  value: string;
  onChange: (code: string) => void;
}) {
  const reason = party.area
    ? `The message names area "${party.area}", which this circle does not have.`
    : 'The message names no area.';
  return (
    <label>
      {reason} Choose the area:{' '}
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Choose an area</option>
        {areas.map((a) => (
          <option key={a.code} value={a.code}>
            {a.code} {a.cities ? `(${a.cities})` : ''}
          </option>
        ))}
      </select>
    </label>
  );
}

function SeasonPicker({
  seasons,
  value,
  onChange,
}: {
  seasons: number[];
  value: string;
  onChange: (season: string) => void;
}) {
  if (seasons.length === 0) return <span>This circle has no season to save a party in.</span>;
  return (
    <label>
      The date is not in a count window this circle has. Choose the season:{' '}
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Choose a season</option>
        {seasons.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </select>
    </label>
  );
}

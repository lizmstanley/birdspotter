import { useState } from 'react';
import type {
  Availability,
  CompanionChoice,
  PersonHistory,
  SeasonDetailsInput,
  TravelPreference,
} from '../db/pgliteDb';
import { AVAILABILITY_LABELS, TRAVEL_CHOICES, TRAVEL_LABELS } from '../services/seasonDetails';

interface Props {
  season: PersonHistory['seasons'][number];
  usualTravel: TravelPreference | null;
  /** Other people with a record this season */
  choices: readonly CompanionChoice[];
  onSave: (details: SeasonDetailsInput) => Promise<void>;
  onCancel: () => void;
  /** True while a change is saving; the buttons wait */
  isSaving: boolean;
}

const AVAILABILITY_CHOICES = Object.keys(AVAILABILITY_LABELS) as Availability[];

export function SeasonDetailsForm({ season, usualTravel, choices, onSave, onCancel, isSaving }: Props) {
  const [availability, setAvailability] = useState<Availability | ''>(season.availability ?? '');
  const [from, setFrom] = useState(season.available_from ?? '');
  const [to, setTo] = useState(season.available_to ?? '');
  const [travel, setTravel] = useState<TravelPreference | ''>(season.travel_preference ?? '');
  const [companionIds, setCompanionIds] = useState<number[]>(season.linked_companions.map((c) => c.participation_id));

  const nameOf = new Map([...season.linked_companions, ...choices].map((c) => [c.participation_id, c.full_name]));
  const addable = choices.filter((c) => !companionIds.includes(c.participation_id));
  const isPartial = availability === 'partial';

  function save() {
    void onSave({
      availability: availability || null,
      available_from: isPartial && from ? from : null,
      available_to: isPartial && to ? to : null,
      travel_preference: travel || null,
      companion_participation_ids: companionIds,
    });
  }

  return (
    <div className="person-form">
      <h3>Edit {season.count_year} Season</h3>
      <div className="person-form-fields">
        <label>
          Free on count day
          <select value={availability} onChange={(e) => setAvailability(e.target.value as Availability | '')}>
            <option value="">Not known</option>
            {AVAILABILITY_CHOICES.map((choice) => (
              <option key={choice} value={choice}>
                {AVAILABILITY_LABELS[choice]}
              </option>
            ))}
          </select>
        </label>
        {isPartial && (
          <>
            <label>
              From (optional)
              <input type="time" value={from} onChange={(e) => setFrom(e.target.value)} />
            </label>
            <label>
              Until (optional)
              <input type="time" value={to} onChange={(e) => setTo(e.target.value)} />
            </label>
          </>
        )}
        <label>
          Drive or walk this season
          <select value={travel} onChange={(e) => setTravel(e.target.value as TravelPreference | '')}>
            <option value="">Usual: {usualTravel ? TRAVEL_LABELS[usualTravel] : 'not known'}</option>
            {TRAVEL_CHOICES.map((choice) => (
              <option key={choice} value={choice}>
                {TRAVEL_LABELS[choice]}
              </option>
            ))}
          </select>
        </label>
        <div className="person-form-wide">
          <span className="person-form-label">Counting with</span>
          <ul className="companion-list">
            {companionIds.map((id) => (
              <li key={id}>
                {nameOf.get(id)}
                <button
                  type="button"
                  className="btn-subtle"
                  disabled={isSaving}
                  onClick={() => setCompanionIds(companionIds.filter((other) => other !== id))}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
          {addable.length > 0 && (
            <select
              aria-label="Add a companion"
              value=""
              onChange={(e) => setCompanionIds([...companionIds, Number(e.target.value)])}
            >
              <option value="">+ Add someone from this season</option>
              {addable.map((c) => (
                <option key={c.participation_id} value={c.participation_id}>
                  {c.full_name}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>
      <div className="row-actions">
        <button type="button" disabled={isSaving} onClick={save}>
          Save Season
        </button>
        <button type="button" className="btn-subtle" disabled={isSaving} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

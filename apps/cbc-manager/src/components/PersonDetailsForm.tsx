import { useState } from 'react';
import type { PersonDetailsInput, PersonHistory, TravelPreference } from '../db/pgliteDb';

interface Props {
  person: PersonHistory['person'];
  onSave: (details: PersonDetailsInput) => Promise<void>;
  onCancel: () => void;
  /** True while a change is saving; the buttons wait */
  isSaving: boolean;
}

export const TRAVEL_LABELS: Record<TravelPreference, string> = {
  drive: 'Drives',
  walk: 'Walks',
  either: 'Drives or walks',
};

const TRAVEL_CHOICES = Object.keys(TRAVEL_LABELS) as TravelPreference[];

export function PersonDetailsForm({ person, onSave, onCancel, isSaving }: Props) {
  const [fullName, setFullName] = useState(person.full_name);
  const [phone, setPhone] = useState(person.phone ?? '');
  const [ebirdUsername, setEbirdUsername] = useState(person.ebird_username ?? '');
  const [travel, setTravel] = useState<TravelPreference | ''>(person.travel_preference ?? '');

  function save() {
    void onSave({
      full_name: fullName,
      phone,
      ebird_username: ebirdUsername,
      travel_preference: travel || null,
    });
  }

  return (
    <div className="person-form">
      <h3>Edit Details</h3>
      <div className="person-form-fields">
        <label>
          Name
          <input value={fullName} onChange={(e) => setFullName(e.target.value)} required />
        </label>
        <label>
          Phone
          <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </label>
        <label>
          eBird username
          <input value={ebirdUsername} onChange={(e) => setEbirdUsername(e.target.value)} />
        </label>
        <label>
          Drive or walk
          <select value={travel} onChange={(e) => setTravel(e.target.value as TravelPreference | '')}>
            <option value="">Not known</option>
            {TRAVEL_CHOICES.map((choice) => (
              <option key={choice} value={choice}>
                {TRAVEL_LABELS[choice]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="row-actions">
        <button type="button" disabled={isSaving || !fullName.trim()} onClick={save}>
          Save Details
        </button>
        <button type="button" className="btn-subtle" disabled={isSaving} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

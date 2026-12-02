import { useState } from 'react';
import type { RosterStatus, RosterStatusChange } from '../db/pgliteDb';

interface Props {
  currentStatus: RosterStatus;
  onSave: (change: RosterStatusChange) => Promise<void>;
  onCancel: () => void;
  /** True while a change is saving; the buttons wait */
  isSaving: boolean;
}

export const ROSTER_STATUS_LABELS: Record<RosterStatus, string> = {
  active: 'Active',
  inactive: 'Inactive (dropped for not responding)',
  removed_requested: 'Removed at their request',
  removed_no_show: 'Removed (no-show)',
  moved_away: 'Moved away',
  deceased: 'Deceased',
  external_contact: 'External contact',
};

const ROSTER_STATUSES = Object.keys(ROSTER_STATUS_LABELS) as RosterStatus[];

export function RosterStatusForm({ currentStatus, onSave, onCancel, isSaving }: Props) {
  const [status, setStatus] = useState<RosterStatus>(currentStatus);
  const [reason, setReason] = useState('');
  const [changedOn, setChangedOn] = useState('');
  const canSave = status !== currentStatus && reason.trim() !== '';

  return (
    <div className="person-form">
      <h3>Change Roster Status</h3>
      <div className="person-form-fields">
        <label>
          New status
          <select value={status} onChange={(e) => setStatus(e.target.value as RosterStatus)}>
            {ROSTER_STATUSES.map((choice) => (
              <option key={choice} value={choice}>
                {ROSTER_STATUS_LABELS[choice]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Date it changed (optional)
          <input type="date" value={changedOn} onChange={(e) => setChangedOn(e.target.value)} />
        </label>
        <label className="person-form-wide">
          Reason
          <input value={reason} onChange={(e) => setReason(e.target.value)} required />
        </label>
      </div>
      <div className="row-actions">
        <button
          type="button"
          disabled={isSaving || !canSave}
          onClick={() => void onSave({ status, reason, changed_on: changedOn || null })}
        >
          Save Status
        </button>
        <button type="button" className="btn-subtle" disabled={isSaving} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

import { useRef, useState } from 'react';
import type { MergeCandidate, MergeChoices, PersonHistory } from '../db/pgliteDb';
import { describeError } from '../services/describeError';
import { planMerge, type MergePlan } from '../services/mergePlan';

interface Props {
  /** The person the dialog shows */
  person: PersonHistory;
  /** Other people in the circle */
  candidates: readonly MergeCandidate[];
  loadPerson: (personId: number) => Promise<PersonHistory | null>;
  onMerge: (keptId: number, droppedId: number, choices: MergeChoices) => Promise<void>;
  onCancel: () => void;
  /** True while a change is saving; the buttons wait */
  isSaving: boolean;
}

interface Choice {
  readonly value: number;
  readonly label: string;
}

function ChoiceGroup({ legend, name, choices, value, onChange }: {
  legend: string;
  name: string;
  choices: readonly Choice[];
  value: number | null;
  onChange: (value: number) => void;
}) {
  return (
    <fieldset className="merge-choice">
      <legend className="person-form-label">{legend}</legend>
      {choices.map((choice) => (
        <label key={choice.value}>
          <input type="radio" name={name} checked={value === choice.value} onChange={() => onChange(choice.value)} />{' '}
          {choice.label}
        </label>
      ))}
    </fieldset>
  );
}

function primaryEmail(history: PersonHistory): string | undefined {
  return history.emails.find((e) => e.is_primary)?.email;
}

/** Two records of one person often share a name, so each is told apart by its primary email. */
function recordLabel(history: PersonHistory): string {
  const email = primaryEmail(history);
  return email ? `${history.person.full_name} (${email})` : history.person.full_name;
}

function planLines(kept: PersonHistory, dropped: PersonHistory, plan: MergePlan): string[] {
  const keptName = kept.person.full_name;
  const droppedName = dropped.person.full_name;
  const primary = primaryEmail(kept);
  const lines = [`${recordLabel(dropped)} is deleted. ${recordLabel(kept)} keeps its name and roster status.`];
  if (plan.moved_emails.length > 0) lines.push(`Emails added as alternates: ${plan.moved_emails.join(', ')}.`);
  if (primary) lines.push(`Primary email stays ${primary}.`);
  lines.push(`Google Group email: ${plan.group_email ?? 'none'}.`);
  if (plan.moved_seasons.length > 0) lines.push(`Seasons moved to ${keptName}: ${plan.moved_seasons.join(', ')}.`);
  if (plan.shared_seasons.length > 0) {
    lines.push(
      `Seasons both have: ${plan.shared_seasons.map((s) => s.count_year).join(', ')}. Areas from both are kept; choose whose RSVP and season details stay below.`
    );
  }
  lines.push(`Notes moved: ${plan.moved_note_count}. Status history entries moved: ${plan.moved_status_count}.`);
  const filled = plan.ebird_conflict ? 'Phone, address, experience,' : 'Phone, address, experience, eBird username,';
  lines.push(`${filled} and drive or walk come from ${droppedName} only where ${keptName} has none.`);
  if (plan.first_year_participated !== null) lines.push(`First year counted: ${plan.first_year_participated}.`);
  lines.push(`A compiler note "Merged from ${droppedName}" is added.`);
  return lines;
}

export function MergePeopleForm({ person, candidates, loadPerson, onMerge, onCancel, isSaving }: Props) {
  const [other, setOther] = useState<PersonHistory | null>(null);
  const [otherId, setOtherId] = useState<number | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isOtherKept, setIsOtherKept] = useState(false);
  /** Season to the id of the person whose RSVP stays; a season not here keeps the kept person's */
  const [rsvpWinners, setRsvpWinners] = useState<Readonly<Record<number, number>>>({});
  const [ebirdWinner, setEbirdWinner] = useState<number | null>(null);
  const latestPick = useRef<number | null>(null);

  async function pickOther(personId: number | null): Promise<void> {
    latestPick.current = personId;
    setOtherId(personId);
    setOther(null);
    setLoadError(null);
    setRsvpWinners({});
    setEbirdWinner(null);
    if (personId === null) return;
    try {
      const history = await loadPerson(personId);
      // A later pick that loaded first keeps the form.
      if (latestPick.current !== personId) return;
      setOther(history);
      if (!history) setLoadError('That person is no longer on the roster.');
    } catch (err) {
      if (latestPick.current === personId) setLoadError(describeError(err));
    }
  }

  const kept = other && isOtherKept ? other : person;
  const dropped = other && isOtherKept ? person : other;
  const plan = dropped ? planMerge(kept, dropped) : null;
  const sides = dropped ? [kept, dropped] : [];
  const canMerge = dropped !== null && plan !== null && (plan.ebird_conflict === null || ebirdWinner !== null);

  function merge() {
    if (!dropped || !plan) return;
    const keptId = kept.person.id;
    const droppedId = dropped.person.id;
    void onMerge(keptId, droppedId, {
      dropped_rsvp_years: plan.shared_seasons
        .filter((s) => rsvpWinners[s.count_year] === droppedId)
        .map((s) => s.count_year),
      ebird_username_from: ebirdWinner === droppedId ? 'dropped' : 'kept',
    });
  }

  return (
    <div className="person-form">
      <h3>Merge With Another Person</h3>
      <p className="muted">Use this when two records are the same counter, such as after they changed email.</p>
      <div className="person-form-fields">
        <label className="person-form-wide">
          Same person as
          <select
            value={otherId ?? ''}
            onChange={(e) => void pickOther(e.target.value ? Number(e.target.value) : null)}
          >
            <option value="">Choose a person</option>
            {candidates.map((c) => (
              <option key={c.person_id} value={c.person_id}>
                {c.full_name}
                {c.email ? ` (${c.email})` : ''}
              </option>
            ))}
          </select>
        </label>
      </div>
      {loadError && <div className="error-box">{loadError}</div>}

      {other && dropped && plan && (
        <>
          <ChoiceGroup
            legend="Record to keep"
            name="merge-keep"
            choices={[person, other].map((h) => ({ value: h.person.id, label: recordLabel(h) }))}
            value={kept.person.id}
            onChange={(id) => setIsOtherKept(id === other.person.id)}
          />
          <ul className="merge-plan">
            {planLines(kept, dropped, plan).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          {plan.shared_seasons.map((s) => (
            <ChoiceGroup
              key={s.count_year}
              legend={`${s.count_year} RSVP and season details`}
              name={`merge-rsvp-${s.count_year}`}
              choices={sides.map((h) => ({
                value: h.person.id,
                label: [recordLabel(h), h === kept ? s.kept_rsvp : s.dropped_rsvp, h === kept ? s.kept_details : s.dropped_details]
                  .filter(Boolean)
                  .join(' · '),
              }))}
              value={rsvpWinners[s.count_year] ?? kept.person.id}
              onChange={(id) => setRsvpWinners((current) => ({ ...current, [s.count_year]: id }))}
            />
          ))}
          {plan.ebird_conflict && (
            <ChoiceGroup
              legend="eBird username"
              name="merge-ebird"
              choices={sides.map((h) => ({ value: h.person.id, label: h.person.ebird_username ?? '' }))}
              value={ebirdWinner}
              onChange={setEbirdWinner}
            />
          )}
        </>
      )}

      <div className="row-actions">
        <button type="button" disabled={isSaving || !canMerge} onClick={merge}>
          Merge
        </button>
        <button type="button" className="btn-subtle" disabled={isSaving} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

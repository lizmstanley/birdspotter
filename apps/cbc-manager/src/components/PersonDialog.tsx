import { useEffect, useRef, useState } from 'react';
import type { CbcDb } from '../db/cbcDb';
import type { CompanionChoice, MergeCandidate, MergeChoices, PersonHistory, PersonNote, TravelPreference } from '../db/pgliteDb';
import { describeError } from '../services/describeError';
import { availabilityText, seasonDetailsLine, TRAVEL_LABELS } from '../services/seasonDetails';
import { MergePeopleForm } from './MergePeopleForm';
import { PersonDetailsForm } from './PersonDetailsForm';
import { PersonEmails } from './PersonEmails';
import { NoteForm, NotesByAuthor } from './PersonNotes';
import { ROSTER_STATUS_LABELS, RosterStatusForm } from './RosterStatusForm';
import { SeasonDetailsForm } from './SeasonDetailsForm';

interface Props {
  db: CbcDb;
  personId: number;
  onClose: () => void;
  /** Runs after each saved change, so the lists behind the dialog show it */
  onChanged: () => void;
  /** Shows another person in the dialog, such as the one kept by a merge */
  onShowPerson: (personId: number) => void;
}

/** A note form holds the note being edited, or null for a new note. */
type OpenForm =
  | { kind: 'details' }
  | { kind: 'status' }
  | { kind: 'season'; choices: CompanionChoice[] }
  | { kind: 'note'; note: PersonNote | null }
  | { kind: 'merge'; candidates: MergeCandidate[] }
  | null;

export function countingSince(firstYear: number | null, seasonsCounted: number): string {
  if (!firstYear) return 'No seasons on record';
  if (seasonsCounted === 0) return 'New this season';
  return `Counting since ${firstYear} · ${seasonsCounted} season${seasonsCounted === 1 ? '' : 's'}`;
}

function seasonTravelText(season: TravelPreference | null, usual: TravelPreference | null): string {
  if (season) return `${TRAVEL_LABELS[season]} this season`;
  if (usual) return `${TRAVEL_LABELS[usual]} (usual)`;
  return 'Drive or walk not known';
}

export function PersonDialog({ db, personId, onClose, onChanged, onShowPerson }: Props) {
  const [history, setHistory] = useState<PersonHistory | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openForm, setOpenForm] = useState<OpenForm>(null);
  const [isSaving, setIsSaving] = useState(false);
  const isPressOnBackdrop = useRef(false);
  const isOpen = useRef(true);

  useEffect(() => {
    isOpen.current = true;
    return () => {
      isOpen.current = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    db.getPersonHistory(personId)
      .then((h) => {
        if (!cancelled) setHistory(h);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(describeError(err));
      });
    return () => {
      cancelled = true;
    };
  }, [db, personId]);

  /** @returns whether the change was saved */
  async function change(task: () => Promise<void>): Promise<boolean> {
    setIsSaving(true);
    try {
      return await saveAndReread(task);
    } finally {
      setIsSaving(false);
    }
  }

  async function saveAndReread(task: () => Promise<void>): Promise<boolean> {
    try {
      await task();
    } catch (err) {
      setError(describeError(err));
      return false;
    }
    setError(null);
    onChanged();
    try {
      setHistory(await db.getPersonHistory(personId));
    } catch (err) {
      setError(describeError(err));
    }
    return true;
  }

  async function changeFromForm(task: () => Promise<void>): Promise<void> {
    if (await change(task)) setOpenForm(null);
  }

  async function openSeasonForm(participationId: number): Promise<void> {
    try {
      const choices = await db.getCompanionChoices(participationId);
      // Another form opened while the choices loaded keeps its typing.
      setOpenForm((current) => current ?? { kind: 'season', choices });
    } catch (err) {
      setError(describeError(err));
    }
  }

  async function openMergeForm(): Promise<void> {
    try {
      const candidates = await db.getMergeCandidates(personId);
      setOpenForm((current) => current ?? { kind: 'merge', candidates });
    } catch (err) {
      setError(describeError(err));
    }
  }

  async function merge(keptId: number, droppedId: number, choices: MergeChoices): Promise<void> {
    if (keptId === personId) {
      await changeFromForm(() => db.mergePeople(keptId, droppedId, choices));
      return;
    }
    // This person is the one deleted, so the dialog moves to the kept person.
    setIsSaving(true);
    try {
      await db.mergePeople(keptId, droppedId, choices);
    } catch (err) {
      setError(describeError(err));
      setIsSaving(false);
      return;
    }
    onChanged();
    // Closed while the merge saved: the compiler is done with the dialog.
    if (isOpen.current) onShowPerson(keptId);
  }

  function togglePin(note: PersonNote): void {
    const { id, ...fields } = note;
    void change(() => db.updateNote(personId, id, { ...fields, is_pinned: !note.is_pinned }));
  }

  const noteForm = openForm?.kind === 'note' ? openForm : null;
  const editingNote = noteForm?.note ?? null;
  // One form at a time: a note action while a form is open would drop its typing or undo a pin it holds.
  const areNoteActionsDisabled = isSaving || openForm !== null;

  const currentSeason = history?.seasons.find((s) => s.count_year === history.person.current_year);
  const currentParticipationId = currentSeason?.participation_id ?? null;

  // Same rule as seasons_counted in v_current_assignments: confirmed with an area, before this season.
  const currentYear = history?.person.current_year ?? Infinity;
  const pastCounted =
    history?.seasons.filter(
      (s) => s.rsvp_status === 'confirmed' && s.areas.length > 0 && s.count_year < currentYear
    ).length ?? 0;

  return (
    // A drag that starts in a field and ends on the backdrop must not close the dialog and lose the typing.
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="person-dialog-title"
      onMouseDown={(e) => {
        isPressOnBackdrop.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (isPressOnBackdrop.current && e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card modal-info">
        <div className="modal-header">
          <h2 id="person-dialog-title">{history?.person.full_name ?? 'Loading...'}</h2>
          <button type="button" onClick={onClose}>
            Close
          </button>
        </div>

        {error && <div className="error-box">{error}</div>}

        {history && (
          <>
            <div className="person-meta muted">
              <span>{countingSince(history.person.first_year_participated, pastCounted)}</span>
              <span>{ROSTER_STATUS_LABELS[history.person.roster_status]}</span>
              {history.person.experience_level && <span>Experience: {history.person.experience_level}</span>}
              {history.person.phone && <span>Phone: {history.person.phone}</span>}
              {history.person.ebird_username && <span>eBird: {history.person.ebird_username}</span>}
              {history.person.travel_preference && <span>{TRAVEL_LABELS[history.person.travel_preference]}</span>}
            </div>

            {openForm === null && (
              <div className="row-actions person-actions">
                <button
                  type="button"
                  className="btn-subtle"
                  disabled={isSaving}
                  onClick={() => setOpenForm({ kind: 'details' })}
                >
                  Edit Details
                </button>
                <button
                  type="button"
                  className="btn-subtle"
                  disabled={isSaving}
                  onClick={() => setOpenForm({ kind: 'status' })}
                >
                  Change Status
                </button>
                <button type="button" className="btn-subtle" disabled={isSaving} onClick={() => void openMergeForm()}>
                  Merge With Another Person
                </button>
              </div>
            )}
            {openForm?.kind === 'details' && (
              <PersonDetailsForm
                person={history.person}
                isSaving={isSaving}
                onSave={(details) => changeFromForm(() => db.updatePerson(personId, details))}
                onCancel={() => setOpenForm(null)}
              />
            )}
            {openForm?.kind === 'merge' && (
              <MergePeopleForm
                person={history}
                candidates={openForm.candidates}
                loadPerson={(id) => db.getPersonHistory(id)}
                isSaving={isSaving}
                onMerge={merge}
                onCancel={() => setOpenForm(null)}
              />
            )}
            {openForm?.kind === 'status' && (
              <RosterStatusForm
                currentStatus={history.person.roster_status}
                isSaving={isSaving}
                onSave={(statusChange) => changeFromForm(() => db.setRosterStatus(personId, statusChange))}
                onCancel={() => setOpenForm(null)}
              />
            )}

            {currentSeason && currentParticipationId !== null && (
              <>
                <h3>This Season</h3>
                <div className="person-meta">
                  <span>
                    {availabilityText(
                      currentSeason.availability,
                      currentSeason.available_from,
                      currentSeason.available_to
                    ) ?? 'Availability not known'}
                  </span>
                  <span>
                    {seasonTravelText(currentSeason.travel_preference, history.person.travel_preference)}
                  </span>
                  <span>
                    {currentSeason.linked_companions.length > 0
                      ? `With ${currentSeason.linked_companions.map((c) => c.full_name).join(', ')}`
                      : 'No companions linked'}
                  </span>
                </div>
                {openForm === null && (
                  <div className="row-actions person-actions">
                    <button
                      type="button"
                      className="btn-subtle"
                      disabled={isSaving}
                      onClick={() => void openSeasonForm(currentParticipationId)}
                    >
                      Edit Season Details
                    </button>
                  </div>
                )}
                {openForm?.kind === 'season' && (
                  <SeasonDetailsForm
                    season={currentSeason}
                    usualTravel={history.person.travel_preference}
                    choices={openForm.choices}
                    isSaving={isSaving}
                    onSave={(details) =>
                      changeFromForm(() => db.updateSeasonDetails(currentParticipationId, details))
                    }
                    onCancel={() => setOpenForm(null)}
                  />
                )}
              </>
            )}

            <h3>Emails</h3>
            <PersonEmails
              emails={history.emails}
              isSaving={isSaving}
              onAdd={(email) => change(() => db.addEmail(personId, email))}
              onRemove={(emailId) => change(() => db.removeEmail(personId, emailId))}
              onMakePrimary={(emailId) => change(() => db.setPrimaryEmail(personId, emailId))}
              onMakeGroup={(emailId) => change(() => db.setGroupEmail(personId, emailId))}
            />

            <h3>Status History</h3>
            <ul className="status-history">
              {history.status_history.map((h) => (
                <li key={h.id}>
                  <strong>{h.changed_on ?? 'Date unknown'}</strong> {ROSTER_STATUS_LABELS[h.status]}
                  {h.reason && <span className="muted"> · {h.reason}</span>}
                </li>
              ))}
            </ul>

            <h3>Notes</h3>
            <div className="person-notes">
              <NotesByAuthor
                notes={history.person_notes}
                areActionsDisabled={areNoteActionsDisabled}
                onEdit={(note) => setOpenForm({ kind: 'note', note })}
                onTogglePin={togglePin}
              />
            </div>
            {noteForm && (
              <NoteForm
                // A new key per note gives each note a fresh form.
                key={editingNote?.id ?? 'new'}
                note={editingNote}
                seasons={history.person.circle_seasons}
                isSaving={isSaving}
                onSave={(note) =>
                  changeFromForm(() =>
                    editingNote ? db.updateNote(personId, editingNote.id, note) : db.addNote(personId, note)
                  )
                }
                onDelete={editingNote ? () => changeFromForm(() => db.deleteNote(personId, editingNote.id)) : undefined}
                onCancel={() => setOpenForm(null)}
              />
            )}
            {openForm === null && (
              <div className="row-actions person-actions">
                <button
                  type="button"
                  className="btn-subtle"
                  disabled={isSaving}
                  onClick={() => setOpenForm({ kind: 'note', note: null })}
                >
                  Add Note
                </button>
              </div>
            )}

            <h3>Seasons</h3>
            <table>
              <thead>
                <tr>
                  <th>Season</th>
                  <th>Area</th>
                  <th>RSVP</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                {history.seasons.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="muted">
                      No seasons on record.
                    </td>
                  </tr>
                ) : (
                  history.seasons.map((s) => (
                    <tr key={s.count_year}>
                      <td>
                        <strong>{s.count_year}</strong>
                      </td>
                      <td>
                        {s.areas.length === 0
                          ? '—'
                          : s.areas.map((area) => (
                              <span key={area.area_code} className="season-area">
                                {area.area_code}
                                {area.is_area_leader && <span className="badge">Leader</span>}
                              </span>
                            ))}
                        {s.counter_type === 'home_feeders' && <span className="muted"> · feeders</span>}
                        {s.preferred_area_codes && s.preferred_area_codes.length > 0 && (
                          <div className="muted">Prefers {s.preferred_area_codes.join(', ')}</div>
                        )}
                        {seasonDetailsLine(s) && <div className="muted">{seasonDetailsLine(s)}</div>}
                      </td>
                      <td>{s.rsvp_status}</td>
                      <td className="notes-cell">
                        <NotesByAuthor
                          notes={s.notes}
                          areActionsDisabled={areNoteActionsDisabled}
                          onEdit={(note) => setOpenForm({ kind: 'note', note })}
                          onTogglePin={togglePin}
                        />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </>
        )}
      </div>
    </div>
  );
}

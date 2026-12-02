import { useState } from 'react';
import type { NoteAuthor, NoteCategory, PersonNote, PersonNoteInput } from '../db/pgliteDb';

export const NOTE_AUTHOR_LABELS: Record<NoteAuthor, string> = {
  counter: "Counter's own words",
  compiler: "Compiler's notes",
};

export const NOTE_CATEGORY_LABELS: Record<NoteCategory, string> = {
  general: 'General',
  coordination: 'Coordination',
  warning: 'Warning',
  future_compiler: 'For a future compiler',
};

const NOTE_AUTHORS = Object.keys(NOTE_AUTHOR_LABELS) as NoteAuthor[];
const NOTE_CATEGORIES = Object.keys(NOTE_CATEGORY_LABELS) as NoteCategory[];

interface NotesByAuthorProps {
  /** Pinned first; each author's notes keep this order */
  notes: readonly PersonNote[];
  onEdit: (note: PersonNote) => void;
  onTogglePin: (note: PersonNote) => void;
  /** True while a change saves or a form is open; the buttons wait */
  areActionsDisabled: boolean;
}

export function NotesByAuthor({ notes, onEdit, onTogglePin, areActionsDisabled }: NotesByAuthorProps) {
  if (notes.length === 0) return <span className="muted">—</span>;
  return (
    <>
      {NOTE_AUTHORS.map((author) => {
        const byAuthor = notes.filter((note) => note.author === author);
        if (byAuthor.length === 0) return null;
        return (
          <div key={author} className={`note-group note-group-${author}`}>
            <div className="note-group-label">{NOTE_AUTHOR_LABELS[author]}</div>
            <ul>
              {byAuthor.map((note) => (
                <li key={note.id}>
                  <span className="note-body">
                    {note.is_pinned && <span className="badge">Pinned</span>}
                    <span className="badge">{NOTE_CATEGORY_LABELS[note.category]}</span> {note.body}
                  </span>
                  <span className="row-actions">
                    <button type="button" className="btn-subtle" disabled={areActionsDisabled} onClick={() => onTogglePin(note)}>
                      {note.is_pinned ? 'Unpin' : 'Pin'}
                    </button>
                    <button type="button" className="btn-subtle" disabled={areActionsDisabled} onClick={() => onEdit(note)}>
                      Edit
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </>
  );
}

const NEW_NOTE: PersonNoteInput = { count_year: null, author: 'compiler', category: 'general', body: '', is_pinned: false };

interface NoteFormProps {
  /** The note being edited, or null for a new one */
  note: PersonNote | null;
  /** The circle's seasons, newest first */
  seasons: readonly number[];
  onSave: (note: PersonNoteInput) => Promise<void>;
  /** Absent for a new note */
  onDelete?: () => Promise<void>;
  onCancel: () => void;
  /** True while a change is saving; the buttons wait */
  isSaving: boolean;
}

export function NoteForm({ note, seasons, onSave, onDelete, onCancel, isSaving }: NoteFormProps) {
  const start = note ?? NEW_NOTE;
  const [countYear, setCountYear] = useState(start.count_year);
  const [author, setAuthor] = useState(start.author);
  const [category, setCategory] = useState(start.category);
  const [body, setBody] = useState(start.body);
  const [isPinned, setIsPinned] = useState(start.is_pinned);

  return (
    <div className="person-form">
      <h3>{note ? 'Edit Note' : 'Add Note'}</h3>
      <div className="person-form-fields">
        <label>
          Season
          <select
            value={countYear ?? ''}
            onChange={(e) => setCountYear(e.target.value === '' ? null : Number(e.target.value))}
          >
            <option value="">None: about the person</option>
            {seasons.map((season) => (
              <option key={season} value={season}>
                {season}
              </option>
            ))}
          </select>
        </label>
        <label>
          Whose words
          <select value={author} onChange={(e) => setAuthor(e.target.value as NoteAuthor)}>
            {NOTE_AUTHORS.map((choice) => (
              <option key={choice} value={choice}>
                {NOTE_AUTHOR_LABELS[choice]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Category
          <select value={category} onChange={(e) => setCategory(e.target.value as NoteCategory)}>
            {NOTE_CATEGORIES.map((choice) => (
              <option key={choice} value={choice}>
                {NOTE_CATEGORY_LABELS[choice]}
              </option>
            ))}
          </select>
        </label>
        <label className="person-form-check">
          <input type="checkbox" checked={isPinned} onChange={(e) => setIsPinned(e.target.checked)} />
          Pinned
        </label>
        <label className="person-form-wide">
          Note
          <textarea value={body} rows={3} autoFocus onChange={(e) => setBody(e.target.value)} required />
        </label>
      </div>
      <div className="row-actions">
        <button
          type="button"
          disabled={isSaving || body.trim() === ''}
          onClick={() => void onSave({ count_year: countYear, author, category, body, is_pinned: isPinned })}
        >
          Save Note
        </button>
        <button type="button" className="btn-subtle" disabled={isSaving} onClick={onCancel}>
          Cancel
        </button>
        {onDelete && (
          <button type="button" className="btn-subtle" disabled={isSaving} onClick={() => void onDelete()}>
            Delete Note
          </button>
        )}
      </div>
    </div>
  );
}

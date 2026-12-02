import { NoteBodyRequiredError, NoteNotFoundError, NoteSeasonNotFoundError } from './errors.ts';
import { circleOf } from './people.ts';
import type { DbClient, Queryable } from './queryable.ts';
import type { PersonNoteInput } from './types.ts';

/** @throws NoteBodyRequiredError */
function requiredBody(personId: number, body: string): string {
  const trimmed = body.trim();
  if (!trimmed) throw new NoteBodyRequiredError(personId);
  return trimmed;
}

/** @throws NoteSeasonNotFoundError when the note has a season the circle does not */
async function checkSeason(tx: Queryable, circleCode: string, personId: number, countYear: number | null): Promise<void> {
  if (countYear === null) return;
  const season = await tx.query('SELECT 1 FROM public.count_years WHERE circle_code = $1 AND year = $2', [
    circleCode,
    countYear,
  ]);
  if (season.rows.length === 0) throw new NoteSeasonNotFoundError(personId, countYear);
}

/** @throws NoteBodyRequiredError, NoteSeasonNotFoundError, PersonNotFoundError */
export async function addNote(db: DbClient, personId: number, note: PersonNoteInput): Promise<void> {
  const body = requiredBody(personId, note.body);
  await db.transaction(async (tx) => {
    const circleCode = await circleOf(tx, personId);
    await checkSeason(tx, circleCode, personId, note.count_year);
    await tx.query(
      `INSERT INTO public.notes (circle_code, person_id, count_year, author, category, body, is_pinned)
       VALUES ($1, $2, $3, $4::public.note_author, $5::public.note_category, $6, $7)`,
      [circleCode, personId, note.count_year, note.author, note.category, body, note.is_pinned]
    );
  });
}

/** @throws NoteBodyRequiredError, NoteSeasonNotFoundError, NoteNotFoundError, PersonNotFoundError */
export async function updateNote(db: DbClient, personId: number, noteId: number, note: PersonNoteInput): Promise<void> {
  const body = requiredBody(personId, note.body);
  await db.transaction(async (tx) => {
    const circleCode = await circleOf(tx, personId);
    await checkSeason(tx, circleCode, personId, note.count_year);
    const updated = await tx.query(
      `UPDATE public.notes
       SET count_year = $3, author = $4::public.note_author, category = $5::public.note_category, body = $6, is_pinned = $7
       WHERE id = $1 AND person_id = $2
       RETURNING id`,
      [noteId, personId, note.count_year, note.author, note.category, body, note.is_pinned]
    );
    if (updated.rows.length === 0) throw new NoteNotFoundError(personId, noteId);
  });
}

/** @throws NoteNotFoundError */
export async function deleteNote(db: DbClient, personId: number, noteId: number): Promise<void> {
  const deleted = await db.query('DELETE FROM public.notes WHERE id = $1 AND person_id = $2 RETURNING id', [
    noteId,
    personId,
  ]);
  if (deleted.rows.length === 0) throw new NoteNotFoundError(personId, noteId);
}

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NoteBodyRequiredError, NoteNotFoundError, NoteSeasonNotFoundError } from './errors.ts';
import { openTestDb, scalar } from './testing/testDb.ts';
import type { CbcDb } from './cbcDb.ts';
import type { PersonHistory, PersonNoteInput } from './types.ts';

const CIRCLE = 'INBL';

async function personIdOf(db: CbcDb, email: string, note?: string): Promise<number> {
  await db.importParticipants(CIRCLE, [{ full_name: email.split('@')[0], email, rsvp_status: 'confirmed', note }], {
    updateExisting: true,
    isCurrentList: false,
    defaultRsvp: 'no_response',
  });
  const assignment = (await db.getAssignments(CIRCLE)).find((row) => row.email === email);
  if (!assignment) throw new Error(`test: no person with ${email}`);
  return assignment.person_id;
}

async function rosterWithAdaAndBea() {
  const ctx = await openTestDb();
  await ctx.db.upsertFavoriteCircle({ code: CIRCLE, name: CIRCLE, center_lat: 39.1, center_lng: -86.5 });
  const ada = await personIdOf(ctx.db, 'ada@example.com', 'Has a scope');
  const bea = await personIdOf(ctx.db, 'bea@example.com');
  const season = (await historyOf(ctx.db, ada)).person.current_year;
  if (season === null) throw new Error('test: the import made no season');
  return { ...ctx, ada, bea, season };
}

async function historyOf(db: CbcDb, personId: number): Promise<PersonHistory> {
  const history = await db.getPersonHistory(personId);
  if (!history) throw new Error(`test: no person ${personId}`);
  return history;
}

const note = (extra: Partial<PersonNoteInput> = {}): PersonNoteInput => ({
  count_year: null,
  author: 'compiler',
  category: 'general',
  body: 'A note',
  is_pinned: false,
  ...extra,
});

const bodies = (notes: PersonHistory['person_notes']) => notes.map((n) => [n.author, n.body]);

test('person notes and season notes come back apart, with author, category, and pin, pinned first', async () => {
  const { db, ada, season } = await rosterWithAdaAndBea();

  await db.addNote(ada, note({ author: 'counter', body: '  Bad knee, short walks only  ' }));
  await db.addNote(ada, note({ category: 'warning', body: 'Left early twice' }));
  await db.addNote(ada, note({ author: 'counter', category: 'coordination', body: 'Rides with Bea', is_pinned: true }));
  await db.addNote(ada, note({ count_year: season, author: 'counter', body: 'Away until noon' }));

  const history = await historyOf(db, ada);
  assert.deepEqual(bodies(history.person_notes), [
    ['counter', 'Rides with Bea'],
    ['counter', 'Bad knee, short walks only'],
    ['compiler', 'Left early twice'],
  ]);
  assert.deepEqual(
    history.person_notes.map((n) => [n.category, n.is_pinned, n.count_year]),
    [['coordination', true, null], ['general', false, null], ['warning', false, null]]
  );
  const seasonNotes = history.seasons.find((s) => s.count_year === season)?.notes ?? [];
  assert.deepEqual(bodies(seasonNotes), [['compiler', 'Has a scope'], ['counter', 'Away until noon']]);
});

test("a note with no text or with a season only another circle has is refused and nothing is saved", async () => {
  const { db, client, ada } = await rosterWithAdaAndBea();
  await client.query(`INSERT INTO public.saved_circles (code, name, center_lat, center_lng) VALUES ('MNBL', 'MNBL', 44.8, -93.3)`);
  await client.query(`INSERT INTO public.count_years (circle_code, year) VALUES ('MNBL', 1999)`);

  await assert.rejects(db.addNote(ada, note({ body: '   ' })), NoteBodyRequiredError);
  await assert.rejects(db.addNote(ada, note({ count_year: 1999 })), NoteSeasonNotFoundError);
  const imported = (await historyOf(db, ada)).seasons[0]?.notes[0];
  if (!imported) throw new Error('test: the import made no note');
  await assert.rejects(db.updateNote(ada, imported.id, note({ count_year: 1999 })), NoteSeasonNotFoundError);
  await assert.rejects(db.updateNote(ada, imported.id, note({ body: '' })), NoteBodyRequiredError);

  assert.equal(await scalar(client, 'SELECT COUNT(*)::INT FROM public.notes'), 1);
  assert.equal((await historyOf(db, ada)).seasons[0]?.notes[0]?.body, 'Has a scope');
});

test('editing a note changes every field, and moving it off its season makes it a person note', async () => {
  const { db, ada, season } = await rosterWithAdaAndBea();
  const imported = (await historyOf(db, ada)).seasons[0]?.notes[0];
  if (!imported) throw new Error('test: the import made no note');

  await db.updateNote(ada, imported.id, {
    count_year: null,
    author: 'counter',
    category: 'future_compiler',
    body: ' Brings a scope ',
    is_pinned: true,
  });

  const history = await historyOf(db, ada);
  assert.deepEqual(history.person_notes, [
    { id: imported.id, count_year: null, author: 'counter', category: 'future_compiler', body: 'Brings a scope', is_pinned: true },
  ]);
  assert.deepEqual(history.seasons.find((s) => s.count_year === season)?.notes, []);
});

test("a note can be edited or deleted only through its own person", async () => {
  const { db, ada, bea } = await rosterWithAdaAndBea();
  const adaNote = (await historyOf(db, ada)).seasons[0]?.notes[0];
  if (!adaNote) throw new Error('test: the import made no note');

  await assert.rejects(db.updateNote(bea, adaNote.id, note({ body: 'Changed' })), NoteNotFoundError);
  await assert.rejects(db.deleteNote(bea, adaNote.id), NoteNotFoundError);

  assert.equal((await historyOf(db, ada)).seasons[0]?.notes[0]?.body, 'Has a scope');
});

test('deleting a note removes it and only it', async () => {
  const { db, ada } = await rosterWithAdaAndBea();
  await db.addNote(ada, note({ body: 'Keep me' }));
  const imported = (await historyOf(db, ada)).seasons[0]?.notes[0];
  if (!imported) throw new Error('test: the import made no note');

  await db.deleteNote(ada, imported.id);

  const history = await historyOf(db, ada);
  assert.deepEqual(history.seasons[0]?.notes, []);
  assert.deepEqual(bodies(history.person_notes), [['compiler', 'Keep me']]);
  await assert.rejects(db.deleteNote(ada, imported.id), NoteNotFoundError);
});

test('a roster note is filed as a compiler note even when the counter said the same thing', async () => {
  const { db, ada, season } = await rosterWithAdaAndBea();
  const imported = (await historyOf(db, ada)).seasons[0]?.notes[0];
  if (!imported) throw new Error('test: the import made no note');
  await db.updateNote(ada, imported.id, note({ count_year: season, author: 'counter', body: 'Has a scope' }));

  await personIdOf(db, 'ada@example.com', 'Has a scope');

  const seasonNotes = (await historyOf(db, ada)).seasons.find((s) => s.count_year === season)?.notes ?? [];
  assert.deepEqual(bodies(seasonNotes), [['counter', 'Has a scope'], ['compiler', 'Has a scope']]);
});

test("the person's history lists their own circle's seasons, newest first, for the note's season choice", async () => {
  const { db, client, ada, season } = await rosterWithAdaAndBea();
  await client.query('INSERT INTO public.count_years (circle_code, year) VALUES ($1, $2)', [CIRCLE, season - 3]);
  await client.query(`INSERT INTO public.saved_circles (code, name, center_lat, center_lng) VALUES ('MNBL', 'MNBL', 44.8, -93.3)`);
  await client.query(`INSERT INTO public.count_years (circle_code, year) VALUES ('MNBL', $1)`, [season - 1]);

  assert.deepEqual((await historyOf(db, ada)).person.circle_seasons, [season, season - 3]);
});

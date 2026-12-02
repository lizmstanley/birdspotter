import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  EbirdUsernameInUseError,
  EmailInUseError,
  LastEmailRemovalError,
  PersonEmailNotFoundError,
  PersonEmailNotPlainError,
  PersonNameRequiredError,
  PrimaryEmailRemovalError,
  StatusReasonRequiredError,
} from './errors.ts';
import { openTestDb, scalar } from './testing/testDb.ts';
import type { CbcDb } from './cbcDb.ts';
import type { PersonDetailsInput } from './types.ts';

const CIRCLE = 'INBL';
const OTHER_CIRCLE = 'MNBL';

async function addCircle(db: CbcDb, code: string) {
  await db.upsertFavoriteCircle({ code, name: code, center_lat: 39.1, center_lng: -86.5 });
}

async function personIdOf(db: CbcDb, circleCode: string, email: string): Promise<number> {
  await db.importParticipants(circleCode, [{ full_name: email.split('@')[0], email, rsvp_status: 'confirmed' }], {
    updateExisting: true,
    isCurrentList: false,
    defaultRsvp: 'no_response',
  });
  const assignment = (await db.getAssignments(circleCode)).find((row) => row.email === email);
  if (!assignment) throw new Error(`test: no person with ${email}`);
  return assignment.person_id;
}

async function rosterWithAdaAndBea() {
  const ctx = await openTestDb();
  await addCircle(ctx.db, CIRCLE);
  await addCircle(ctx.db, OTHER_CIRCLE);
  const ada = await personIdOf(ctx.db, CIRCLE, 'ada@example.com');
  const bea = await personIdOf(ctx.db, CIRCLE, 'bea@example.com');
  return { ...ctx, ada, bea };
}

async function emailsOf(db: CbcDb, personId: number) {
  const history = await db.getPersonHistory(personId);
  return (history?.emails ?? []).map((e) => ({ email: e.email, primary: e.is_primary, group: e.is_group_email }));
}

async function emailId(db: CbcDb, personId: number, email: string): Promise<number> {
  const found = (await db.getPersonHistory(personId))?.emails.find((e) => e.email === email);
  if (!found) throw new Error(`test: ${email} is not on person ${personId}`);
  return found.id;
}

const details = (extra: Partial<PersonDetailsInput> = {}): PersonDetailsInput => ({
  full_name: 'Ada Lovelace',
  phone: null,
  ebird_username: null,
  travel_preference: null,
  ...extra,
});

test('editing a person saves trimmed details and stores blank ones as empty', async () => {
  const { db, ada } = await rosterWithAdaAndBea();
  await db.updatePerson(ada, details({ phone: '812-555-0100', ebird_username: 'adal', travel_preference: 'walk' }));

  await db.updatePerson(
    ada,
    details({ full_name: '  Ada King  ', phone: '   ', ebird_username: ' adak ', travel_preference: 'drive' })
  );

  const person = (await db.getPersonHistory(ada))?.person;
  assert.deepEqual(
    [person?.full_name, person?.phone, person?.ebird_username, person?.travel_preference],
    ['Ada King', null, 'adak', 'drive']
  );
});

test('a blank name is refused and the person keeps their old one', async () => {
  const { db, ada } = await rosterWithAdaAndBea();

  await assert.rejects(db.updatePerson(ada, details({ full_name: '   ' })), PersonNameRequiredError);

  assert.equal((await db.getPersonHistory(ada))?.person.full_name, 'ada');
});

test('an eBird username another person in the circle has, in any case, is refused with their name', async () => {
  const { db, ada, bea } = await rosterWithAdaAndBea();
  const zed = await personIdOf(db, OTHER_CIRCLE, 'zed@example.com');
  await db.updatePerson(bea, details({ full_name: 'Bea Example', ebird_username: 'BeaEx' }));

  await assert.rejects(
    db.updatePerson(ada, details({ ebird_username: 'beaex' })),
    (err: unknown) => err instanceof EbirdUsernameInUseError && err.otherPersonId === bea && err.otherPersonName === 'Bea Example'
  );
  await db.updatePerson(zed, details({ full_name: 'Zed', ebird_username: 'beaex' }));
  await db.updatePerson(bea, details({ full_name: 'Bea Example', ebird_username: 'BEAEX' }));

  assert.equal((await db.getPersonHistory(ada))?.person.ebird_username, null);
  assert.equal((await db.getPersonHistory(bea))?.person.ebird_username, 'BEAEX');
});

test('a status change updates the person and adds a dated history row, newest first', async () => {
  const { db, ada } = await rosterWithAdaAndBea();

  await db.setRosterStatus(ada, { status: 'inactive', reason: ' No answer two years ', changed_on: '2026-11-02' });
  await db.setRosterStatus(ada, { status: 'active', reason: 'Wrote back', changed_on: null });

  const history = await db.getPersonHistory(ada);
  assert.equal(history?.person.roster_status, 'active');
  assert.deepEqual(
    history?.status_history.map((h) => [h.status, h.changed_on, h.reason]),
    [
      ['active', null, 'Wrote back'],
      ['inactive', '2026-11-02', 'No answer two years'],
      ['active', null, null],
    ]
  );
});

test('a status change with no reason, or to the status the person has, writes nothing', async () => {
  const { db, client, ada } = await rosterWithAdaAndBea();

  await assert.rejects(db.setRosterStatus(ada, { status: 'moved_away', reason: '  ', changed_on: null }), StatusReasonRequiredError);
  await db.setRosterStatus(ada, { status: 'active', reason: 'Still here', changed_on: null });

  assert.equal((await db.getPersonHistory(ada))?.person.roster_status, 'active');
  assert.equal(await scalar(client, 'SELECT COUNT(*)::INT FROM public.person_status_history WHERE person_id = $1', [ada]), 1);
});

test('a status change with a date that is not a real day is refused and changes nothing', async () => {
  const { db, ada } = await rosterWithAdaAndBea();

  await assert.rejects(db.setRosterStatus(ada, { status: 'deceased', reason: 'Obituary', changed_on: '2026-02-30' }), /out of range/);

  assert.equal((await db.getPersonHistory(ada))?.person.roster_status, 'active');
});

test('an added email is not primary, and an email already in the circle is refused with its person', async () => {
  const { db, ada, bea } = await rosterWithAdaAndBea();

  await db.addEmail(ada, ' Ada@Home.example.com ');
  await assert.rejects(
    db.addEmail(ada, 'BEA@example.com'),
    (err: unknown) => err instanceof EmailInUseError && err.otherPersonId === bea && err.otherPersonName === 'bea'
  );
  await assert.rejects(db.addEmail(ada, 'ada@example.com'), EmailInUseError);
  await assert.rejects(db.addEmail(ada, 'ada@example.com, bea@example.com'), PersonEmailNotPlainError);

  assert.deepEqual(await emailsOf(db, ada), [
    { email: 'ada@example.com', primary: true, group: false },
    { email: 'ada@home.example.com', primary: false, group: false },
  ]);
});

test('an email from another circle can be added', async () => {
  const { db, ada } = await rosterWithAdaAndBea();
  await personIdOf(db, OTHER_CIRCLE, 'zed@example.com');

  await db.addEmail(ada, 'zed@example.com');

  assert.equal((await emailsOf(db, ada)).length, 2);
});

test('the last email and the primary email cannot be removed; another email can', async () => {
  const { db, ada } = await rosterWithAdaAndBea();
  const primary = await emailId(db, ada, 'ada@example.com');

  await assert.rejects(db.removeEmail(ada, primary), LastEmailRemovalError);
  await db.addEmail(ada, 'ada@home.example.com');
  await assert.rejects(db.removeEmail(ada, primary), PrimaryEmailRemovalError);
  await db.removeEmail(ada, await emailId(db, ada, 'ada@home.example.com'));

  assert.deepEqual(await emailsOf(db, ada), [{ email: 'ada@example.com', primary: true, group: false }]);
});

test('an email of another person cannot be removed through this one', async () => {
  const { db, ada, bea } = await rosterWithAdaAndBea();
  await db.addEmail(ada, 'ada@home.example.com');

  await assert.rejects(db.removeEmail(ada, await emailId(db, bea, 'bea@example.com')), PersonEmailNotFoundError);

  assert.equal((await emailsOf(db, bea)).length, 1);
});

test('marking an email primary or Google Group moves the mark from the old one', async () => {
  const { db, ada } = await rosterWithAdaAndBea();
  await db.addEmail(ada, 'ada@home.example.com');
  const home = await emailId(db, ada, 'ada@home.example.com');
  const work = await emailId(db, ada, 'ada@example.com');

  await db.setGroupEmail(ada, work);
  await db.setGroupEmail(ada, home);
  await db.setPrimaryEmail(ada, home);
  await db.removeEmail(ada, work);

  assert.deepEqual(await emailsOf(db, ada), [{ email: 'ada@home.example.com', primary: true, group: true }]);
});

test('marking another person email primary is refused and the old primary stays', async () => {
  const { db, ada, bea } = await rosterWithAdaAndBea();

  await assert.rejects(db.setPrimaryEmail(ada, await emailId(db, bea, 'bea@example.com')), PersonEmailNotFoundError);
  await assert.rejects(db.setGroupEmail(ada, await emailId(db, bea, 'bea@example.com')), PersonEmailNotFoundError);

  assert.deepEqual(await emailsOf(db, ada), [{ email: 'ada@example.com', primary: true, group: false }]);
  assert.deepEqual(await emailsOf(db, bea), [{ email: 'bea@example.com', primary: true, group: false }]);
});

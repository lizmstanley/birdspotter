import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { PersonHistory, PersonNote } from '../db/pgliteDb.ts';
import { planMerge } from './mergePlan.ts';

type Season = PersonHistory['seasons'][number];

function season(countYear: number, rsvp: string | null, notes: PersonNote[] = []): Season {
  return {
    count_year: countYear,
    participation_id: rsvp === null ? null : countYear,
    rsvp_status: rsvp ?? 'no record',
    areas: [],
    counter_type: null,
    preferred_area_codes: null,
    availability: null,
    available_from: null,
    available_to: null,
    travel_preference: null,
    linked_companions: [],
    notes,
  };
}

function note(id: number, countYear: number | null): PersonNote {
  return { id, count_year: countYear, author: 'compiler', category: 'general', body: 'A note', is_pinned: false };
}

function email(address: string, isGroup = false): PersonHistory['emails'][number] {
  return {
    id: address.length,
    email: address,
    is_primary: false,
    is_group_email: isGroup,
    is_group_email_chosen: false,
    on_current_list: false,
    in_audubon_list: false,
  };
}

function person(fields: {
  ebird: string | null;
  firstYear: number | null;
  seasons: Season[];
  emails: PersonHistory['emails'];
  notes?: PersonNote[];
}): PersonHistory {
  return {
    person: {
      id: 1,
      full_name: 'Ada',
      roster_status: 'active',
      experience_level: null,
      phone: null,
      ebird_username: fields.ebird,
      travel_preference: null,
      first_year_participated: fields.firstYear,
      current_year: 2026,
      circle_seasons: [2026, 2025, 2024],
    },
    emails: fields.emails,
    status_history: [{ id: 1, status: 'active', changed_on: null, reason: null }],
    seasons: fields.seasons,
    person_notes: fields.notes ?? [],
  };
}

test('a plan lists shared seasons with both RSVPs, and the seasons and emails that move', () => {
  const kept = person({
    ebird: 'adal',
    firstYear: 2025,
    seasons: [
      {
        ...season(2026, 'no_response'),
        counter_type: 'home_feeders',
        preferred_area_codes: ['A', 'B'],
        travel_preference: 'walk',
        linked_companions: [{ participation_id: 30, person_id: 3, full_name: 'Bea' }],
      },
      season(2025, 'confirmed'),
    ],
    emails: [email('ada@example.com')],
  });
  const dropped = person({
    ebird: 'AdaL',
    firstYear: 2024,
    seasons: [season(2026, 'confirmed', [note(2, 2026)]), season(2025, null, [note(3, 2025)]), season(2024, 'declined')],
    emails: [email('ada@home.example.com', true), email('ada.old@example.com')],
    notes: [note(4, null)],
  });

  assert.deepEqual(planMerge(kept, dropped), {
    shared_seasons: [
      { count_year: 2026, kept_rsvp: 'no_response', dropped_rsvp: 'confirmed', kept_details: 'Feeders · Prefers A, B · Walks', dropped_details: '' },
    ],
    moved_seasons: [2024],
    moved_emails: ['ada@home.example.com', 'ada.old@example.com'],
    group_email: 'ada@home.example.com',
    first_year_participated: 2024,
    ebird_conflict: null,
    moved_note_count: 3,
    moved_status_count: 1,
  });
});

test('a plan keeps the kept Google Group email and flags two different eBird usernames', () => {
  const kept = person({ ebird: 'adal', firstYear: null, seasons: [], emails: [email('ada@example.com', true)] });
  const dropped = person({ ebird: 'adalove', firstYear: 2024, seasons: [], emails: [email('ada@home.example.com', true)] });

  const plan = planMerge(kept, dropped);

  assert.deepEqual(
    [plan.group_email, plan.ebird_conflict, plan.first_year_participated],
    ['ada@example.com', { kept: 'adal', dropped: 'adalove' }, 2024]
  );
});

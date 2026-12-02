import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AssignmentRow, CompanionLink } from '../db/pgliteDb.ts';
import { availabilityText, companionsToAdd, companionsToReassign, seasonDetailsLine } from './seasonDetails.ts';

type Row = Pick<AssignmentRow, 'participation_id' | 'area' | 'full_name' | 'linked_companions'>;

const link = (participationId: number, name: string): CompanionLink => ({
  participation_id: participationId,
  person_id: participationId,
  full_name: name,
});

function row(participationId: number, name: string, area: string | null, companions: CompanionLink[] = []): Row {
  return { participation_id: participationId, full_name: name, area, linked_companions: companions };
}

// Ada (1) has just moved from 1A to 2B. Her companions: Grace in 1A, Linus with no area, Ben in 3C, Joan already in 2B.
// Hedy (6) is linked but declined, so she has no row.
const ADA_LINKS = [link(2, 'Grace'), link(3, 'Linus'), link(4, 'Ben'), link(5, 'Joan'), link(6, 'Hedy')];
const ROWS: Row[] = [
  row(1, 'Ada', '2B', ADA_LINKS),
  row(2, 'Grace', '1A'),
  row(3, 'Linus', null),
  row(4, 'Ben', '3C'),
  row(5, 'Joan', '2B'),
];

test('availability reads as a full day, a window, one end of a window, or not known', () => {
  assert.deepEqual(
    [
      availabilityText('full_day', null, null),
      availabilityText('partial', '05:00', '09:30'),
      availabilityText('partial', '13:00', null),
      availabilityText('partial', null, '11:00'),
      availabilityText('partial', null, null),
      availabilityText(null, null, null),
    ],
    ['Full day', 'Free 05:00 to 09:30', 'Free from 13:00', 'Free until 11:00', 'Part of the day', null]
  );
});

test('the details line joins what is known and is empty when nothing is', () => {
  const known = {
    availability: 'partial' as const,
    available_from: null,
    available_to: '12:00',
    travel_preference: 'walk' as const,
    linked_companions: [link(2, 'Grace'), link(3, 'Linus')],
  };
  const unknown = { availability: null, available_from: null, available_to: null, travel_preference: null, linked_companions: [] };

  assert.equal(seasonDetailsLine(known), 'Free until 12:00 · Walks · With Grace, Linus');
  assert.equal(seasonDetailsLine(unknown), '');
});

test('a move offers the same move to companions in the old area, the area to unassigned ones, and lists those placed elsewhere', () => {
  const offer = companionsToReassign(ROWS, 1, '1A', '2B');

  assert.deepEqual(offer, {
    changes: [
      { participation_id: 2, full_name: 'Grace', from_area: '1A' },
      { participation_id: 3, full_name: 'Linus', from_area: null },
    ],
    staying: [{ full_name: 'Ben', areas: ['3C'] }],
  });
});

test('assigning an unassigned person offers the area to unassigned companions only', () => {
  const offer = companionsToReassign(ROWS, 1, null, '2B');

  assert.deepEqual(
    [offer.changes.map((c) => [c.full_name, c.from_area]), offer.staying.map((c) => c.full_name)],
    [[['Linus', null]], ['Grace', 'Ben']]
  );
});

test('adding an area offers it to every listed companion not in it yet', () => {
  const offer = companionsToAdd(ROWS, 1, '2B');

  assert.deepEqual(
    offer.changes.map((c) => [c.full_name, c.from_area]),
    [
      ['Grace', null],
      ['Linus', null],
      ['Ben', null],
    ]
  );
});

test('a person with no companions gets no offer', () => {
  assert.deepEqual(companionsToReassign(ROWS, 2, '3C', '1A'), { changes: [], staying: [] });
});

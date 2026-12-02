import type { AreaOption, AssignmentRow } from '../db/pgliteDb';
import { areasByParticipation } from '../services/rosterSummary';
import { seasonDetailsLine } from '../services/seasonDetails';
import { AddAreaSelect, AreaSelect, LeaderToggle } from './AreaAssignmentControls';
import { countingSince } from './PersonDialog';

interface Props {
  circleCode: string;
  assignments: readonly AssignmentRow[];
  countedAreas: readonly AreaOption[];
  onReassign: (participationId: number, fromArea: string | null, toArea: string) => void;
  onAddArea: (participationId: number, areaCode: string) => void;
  onSetLeader: (participationId: number, areaCode: string, isLeader: boolean) => void;
  onOpenPerson: (personId: number) => void;
}

export function AssignmentsTab({
  circleCode,
  assignments,
  countedAreas,
  onReassign,
  onAddArea,
  onSetLeader,
  onOpenPerson,
}: Props) {
  const personAreas = areasByParticipation(assignments);
  return (
    <div className="card">
      <h2>{circleCode} — Current Season Assignments</h2>
      <table>
        <thead>
          <tr>
            <th>Area</th>
            <th>Counter</th>
            <th>Email</th>
            <th>Type</th>
            <th>RSVP</th>
            <th>Active / Pinned Notes</th>
          </tr>
        </thead>
        <tbody>
          {assignments.length === 0 ? (
            <tr>
              <td colSpan={6} className="muted">
                No assignments yet for {circleCode}. Import a spreadsheet or add participants.
              </td>
            </tr>
          ) : (
            assignments.map((row) => (
              <tr key={`${row.participation_id}:${row.area ?? ''}`}>
                <td>
                  <AreaSelect
                    row={row}
                    areas={countedAreas}
                    personAreas={personAreas.get(row.participation_id) ?? []}
                    onReassign={onReassign}
                  />
                  {row.area && (
                    <AddAreaSelect
                      row={row}
                      areas={countedAreas}
                      personAreas={personAreas.get(row.participation_id) ?? []}
                      onAddArea={onAddArea}
                    />
                  )}
                </td>
                <td>
                  <button type="button" className="link-btn" onClick={() => onOpenPerson(row.person_id)}>
                    <strong>{row.full_name}</strong>
                  </button>
                  <LeaderToggle row={row} onSetLeader={onSetLeader} />
                  <span className="muted person-since">
                    {countingSince(row.first_year_participated, row.seasons_counted)}
                  </span>
                  {seasonDetailsLine(row) && <span className="muted person-since">{seasonDetailsLine(row)}</span>}
                </td>
                <td>{row.email ?? '—'}</td>
                <td>
                  {row.counter_type ? (
                    <span className={`pill ${row.counter_type === 'home_feeders' ? 'pill-feeder' : 'pill-field'}`}>
                      {row.counter_type.replace('_', ' ')}
                    </span>
                  ) : (
                    '—'
                  )}
                </td>
                <td>
                  <span className={`pill ${row.rsvp_status === 'confirmed' ? 'pill-confirmed' : 'pill-undecided'}`}>
                    {row.rsvp_status}
                  </span>
                </td>
                <td className="notes-cell">{row.active_notes || '—'}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

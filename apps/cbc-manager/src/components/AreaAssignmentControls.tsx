import type { AreaOption, AssignmentRow } from '../db/pgliteDb';

function areaLabel(area: AreaOption): string {
  return `${area.code} ${area.cities ? `(${area.cities})` : ''}`;
}

interface AreaSelectProps {
  row: AssignmentRow;
  areas: readonly AreaOption[];
  /** Every area the person has this season, so no area is offered twice. */
  personAreas: readonly string[];
  onReassign: (participationId: number, fromArea: string | null, toArea: string) => void;
}

/** Changes this row's area only; the person's other areas stay. */
export function AreaSelect({ row, areas, personAreas, onReassign }: AreaSelectProps) {
  return (
    <select
      aria-label={`Area for ${row.full_name}`}
      value={row.area ?? ''}
      onChange={(e) => onReassign(row.participation_id, row.area, e.target.value)}
    >
      <option value="">Unassigned</option>
      {areas
        .filter((a) => a.code === row.area || !personAreas.includes(a.code))
        .map((a) => (
          <option key={a.code} value={a.code}>
            {areaLabel(a)}
          </option>
        ))}
    </select>
  );
}

interface AddAreaSelectProps {
  row: AssignmentRow;
  areas: readonly AreaOption[];
  personAreas: readonly string[];
  onAddArea: (participationId: number, areaCode: string) => void;
}

export function AddAreaSelect({ row, areas, personAreas, onAddArea }: AddAreaSelectProps) {
  const addable = areas.filter((a) => !personAreas.includes(a.code));
  if (addable.length === 0) return null;
  return (
    <select
      className="add-area-select"
      aria-label={`Add an area for ${row.full_name}`}
      value=""
      onChange={(e) => onAddArea(row.participation_id, e.target.value)}
    >
      <option value="">+ Add area</option>
      {addable.map((a) => (
        <option key={a.code} value={a.code}>
          {areaLabel(a)}
        </option>
      ))}
    </select>
  );
}

interface LeaderToggleProps {
  row: AssignmentRow;
  onSetLeader: (participationId: number, areaCode: string, isLeader: boolean) => void;
}

/** Marks the person leader of this row's area only. */
export function LeaderToggle({ row, onSetLeader }: LeaderToggleProps) {
  const area = row.area;
  if (!area) return null;
  return (
    <label className="leader-toggle" title={`Lead area ${area}. The area's share link lists its leaders.`}>
      <input
        type="checkbox"
        checked={row.is_area_leader}
        onChange={(e) => onSetLeader(row.participation_id, area, e.target.checked)}
      />
      Leader
    </label>
  );
}

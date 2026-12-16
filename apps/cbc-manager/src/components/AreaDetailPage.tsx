import { useState } from 'react';
import type { AreaOption, AreaPartyTotals, AssignmentRow, Party } from '../db/pgliteDb';
import type { AreaLinkData } from '../services/areaLink';
import { areasByParticipation } from '../services/rosterSummary';
import { seasonDetailsLine } from '../services/seasonDetails';
import { areaDisplayName } from './map/mapText';
import { AreaSelect, LeaderToggle } from './AreaAssignmentControls';
import { AreaPartiesCard } from './AreaPartiesCard';
import { CounterNoteEditor } from './CounterNoteEditor';
import { countingSince } from './PersonDialog';
import { ShareAreaPanel } from './ShareAreaPanel';

interface Props {
  circleCode: string;
  areaCode: string;
  areaLabel?: string | null;
  isCounted: boolean;
  resultsReceived: boolean;
  areaInfo?: AreaOption | null;
  allAreas: AreaOption[];
  assignments: AssignmentRow[];
  /** Null when the area has no outline to share. */
  areaLinkData: AreaLinkData | null;
  backLabel: string;
  onBack: () => void;
  onOpenPerson: (personId: number) => void;
  onReassign: (participationId: number, fromArea: string | null, toArea: string) => Promise<void>;
  onSetLeader: (participationId: number, areaCode: string, isLeader: boolean) => Promise<void>;
  onCopyBcc: (emails: string[], label: string) => void;
  onShareLink: (title: string, url: string) => void;
  onCopyLink: (url: string) => void;
  onOpenAllAreas: () => void;
  onToggleCounted: (areaCode: string, isCounted: boolean) => Promise<void>;
  onToggleResultsReceived: (areaCode: string, received: boolean) => Promise<void>;
  onSaveCounterNote: (areaCode: string, note: string) => Promise<void>;
  /** This area's parties for the current season, by start time */
  parties: Party[];
  partyTotals: AreaPartyTotals | null;
  defaultPartyDate: string;
  /** Counted and not counted, so a party can move to any of the circle's areas */
  everyArea: AreaOption[];
  onSaveParty: (party: Party) => Promise<boolean>;
  onRemoveParty: (party: Party) => void;
}

export function AreaDetailPage({
  circleCode,
  areaCode,
  areaLabel,
  isCounted,
  resultsReceived,
  areaInfo,
  allAreas,
  assignments,
  areaLinkData,
  backLabel,
  onBack,
  onOpenPerson,
  onReassign,
  onSetLeader,
  onCopyBcc,
  onShareLink,
  onCopyLink,
  onOpenAllAreas,
  onToggleCounted,
  onToggleResultsReceived,
  onSaveCounterNote,
  parties,
  partyTotals,
  defaultPartyDate,
  everyArea,
  onSaveParty,
  onRemoveParty,
}: Props) {
  const areaAssignments = assignments.filter(
    (a) => (a.area ?? '').toUpperCase() === areaCode.toUpperCase()
  );
  const personAreas = areasByParticipation(assignments);
  const emails = areaAssignments.map((a) => a.email).filter((e): e is string => Boolean(e));
  const title = areaDisplayName(areaCode);
  const [isSharing, setIsSharing] = useState(false);
  const savedNote = areaInfo?.counter_note ?? '';

  return (
    <div className="stack">
      <div className="card">
        <div className="card-header">
          <div>
            <button type="button" onClick={onBack} style={{ marginBottom: 10 }}>
              &larr; Back to {backLabel}
            </button>
            <h2>
              {circleCode} &mdash; {title}
              {areaInfo?.cities ? ` (${areaInfo.cities})` : ''}
            </h2>
            {areaLabel && areaLabel !== areaCode && (
              <p className="muted">Map Outline Label: {areaLabel}</p>
            )}
          </div>
          <div className="row-actions">
            {isCounted && (
              <label
                className="results-checkbox-pill"
                title="Check this when the area's count results come in. Checked areas leave Awaiting Results."
              >
                <input
                  type="checkbox"
                  checked={resultsReceived}
                  onChange={(e) => void onToggleResultsReceived(areaCode, e.target.checked)}
                />
                <span>Results Received</span>
              </label>
            )}
            <button
              type="button"
              className="btn-subtle"
              title={
                isCounted
                  ? "Skip this area this season. It stays on the map in gray but leaves Open Areas and assignments."
                  : 'Count this area again. It shows up in Open Areas and assignments.'
              }
              onClick={() => void onToggleCounted(areaCode, !isCounted)}
            >
              {isCounted ? 'Mark as Not Counted' : 'Restore to Counted'}
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={emails.length === 0}
              title="Copy the emails of everyone assigned to this area, for the BCC line of one email"
              onClick={() => onCopyBcc(emails, `${title}`)}
            >
              Copy Area BCC ({emails.length})
            </button>
            {areaLinkData && (
              <button
                type="button"
                aria-expanded={isSharing}
                title="Make a link and QR code that open this area in CBC Scout"
                onClick={() => setIsSharing(!isSharing)}
              >
                {isSharing ? 'Hide Share Area' : 'Share Area'}
              </button>
            )}
          </div>
        </div>

        {areaLinkData && isSharing && (
          <ShareAreaPanel
            title={`${circleCode} ${title}`}
            linkData={areaLinkData}
            onShareLink={onShareLink}
            onCopyLink={onCopyLink}
            onOpenAllAreas={onOpenAllAreas}
          />
        )}

        <div className="stats-grid" style={{ marginTop: 12, marginBottom: 0 }}>
          <div className="stat-card">
            <div className="stat-label">Assigned Counters</div>
            <div className="stat-value">{areaAssignments.length}</div>
            <div className="stat-sub">
              {areaAssignments.filter((a) => a.is_area_leader).length} leader(s)
            </div>
          </div>
          <div className="stat-card stat-amber">
            <div className="stat-label">Coverage Status</div>
            <div className="stat-value">
              {areaAssignments.some(
                (a) => a.rsvp_status === 'confirmed' && (a.counter_type === 'field' || a.counter_type === 'both')
              )
                ? 'Covered'
                : 'Open'}
            </div>
            <div className="stat-sub">
              {areaInfo?.notable_spots || 'No notable spots listed'}
            </div>
          </div>
        </div>

        {areaInfo?.active_restrictions && (
          <div className="error-box" style={{ marginTop: 14, marginBottom: 0 }}>
            <strong>Active Restriction:</strong> {areaInfo.active_restrictions}
          </div>
        )}

        <CounterNoteEditor
          key={`${areaCode}\n${savedNote}`}
          areaCode={areaCode}
          savedNote={savedNote}
          onSave={onSaveCounterNote}
        />
      </div>

      <AreaPartiesCard
        areaTitle={title}
        areaCode={areaInfo?.code ?? areaCode}
        parties={parties}
        totals={partyTotals}
        defaultDate={defaultPartyDate}
        allAreas={everyArea}
        onSaveParty={onSaveParty}
        onRemoveParty={onRemoveParty}
      />

      <div className="card">
        <h2>Counters Assigned to {title} ({areaAssignments.length})</h2>
        <table>
          <thead>
            <tr>
              <th>Counter</th>
              <th>Email</th>
              <th>Type</th>
              <th>RSVP</th>
              <th>Reassign Area</th>
              <th>Active / Pinned Notes</th>
            </tr>
          </thead>
          <tbody>
            {areaAssignments.length === 0 ? (
              <tr>
                <td colSpan={6} className="muted">
                  No counters are currently assigned to {title}. You can assign counters from the
                  Assignments tab or import a roster spreadsheet.
                </td>
              </tr>
            ) : (
              areaAssignments.map((row) => (
                <tr key={row.participation_id}>
                  <td>
                    <button type="button" className="link-btn" onClick={() => onOpenPerson(row.person_id)}>
                      <strong>{row.full_name}</strong>
                    </button>
                    <LeaderToggle row={row} onSetLeader={(id, area, isLeader) => void onSetLeader(id, area, isLeader)} />
                    <span className="muted person-since">
                      {countingSince(row.first_year_participated, row.seasons_counted)}
                    </span>
                    {seasonDetailsLine(row) && <span className="muted person-since">{seasonDetailsLine(row)}</span>}
                  </td>
                  <td>{row.email ?? '—'}</td>
                  <td>
                    {row.counter_type ? (
                      <span
                        className={`pill ${
                          row.counter_type === 'home_feeders' ? 'pill-feeder' : 'pill-field'
                        }`}
                      >
                        {row.counter_type.replace('_', ' ')}
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td>
                    <span
                      className={`pill ${
                        row.rsvp_status === 'confirmed' ? 'pill-confirmed' : 'pill-undecided'
                      }`}
                    >
                      {row.rsvp_status}
                    </span>
                  </td>
                  <td>
                    <AreaSelect
                      row={row}
                      areas={allAreas}
                      personAreas={personAreas.get(row.participation_id) ?? []}
                      onReassign={(id, fromArea, toArea) => void onReassign(id, fromArea, toArea)}
                    />
                  </td>
                  <td className="notes-cell">{row.active_notes || '—'}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

import { useState } from 'react';
import { useCircleLeaders } from '@birdspotter/birding-core/useCircleLeaders.ts';
import type { SavedCircle } from '../db/pgliteDb';
import { countDateInSeason, isoDay } from '../services/countDay';
import type { EffortShareKind } from '../services/effortShare';
import { circleLeadersText } from '../services/circleLeaders';
import { countWindowEnd, countWindowStart } from '../services/season';
import { EffortShareFields } from './EffortShareFields';

export interface CircleInfoInput {
  results_email: string;
  effort_share: EffortShareKind;
  effort_form_url: string;
  count_date: string;
}

const SHARE_SUMMARIES: Readonly<Record<EffortShareKind, string>> = {
  email: 'Email',
  form: 'Web form or site',
  none: "Don't share",
};

interface Props {
  circle: SavedCircle;
  isRefreshing: boolean;
  onRefreshFromAudubon: () => void;
  /** @returns true when the info was saved */
  onSave: (info: CircleInfoInput) => Promise<boolean>;
}

export function CircleInfoBar({ circle, isRefreshing, onRefreshFromAudubon, onSave }: Props) {
  const [isEditing, setIsEditing] = useState(false);
  const leaders = useCircleLeaders(circle.code);
  const [resultsEmail, setResultsEmail] = useState('');
  const [effortShare, setEffortShare] = useState<EffortShareKind>('email');
  const [formUrl, setFormUrl] = useState('');
  const [countDate, setCountDate] = useState('');

  const season = circle.current_year;

  function startEditing() {
    setResultsEmail(circle.results_email ?? '');
    setEffortShare(circle.effort_share);
    setFormUrl(circle.effort_form_url ?? '');
    setCountDate(season === null ? '' : (countDateInSeason(circle.count_date, season) ?? ''));
    setIsEditing(true);
  }

  async function save() {
    const isSaved = await onSave({
      results_email: resultsEmail,
      effort_share: effortShare,
      effort_form_url: formUrl,
      count_date: countDate,
    });
    if (isSaved) setIsEditing(false);
  }

  return (
    <section className="circle-info-bar" aria-label="Circle Details">
      {isEditing ? (
        <div className="circle-info-edit">
          <label>
            <span>Count Date</span>
            <input
              type="date"
              min={season === null ? undefined : isoDay(countWindowStart(season))}
              max={season === null ? undefined : isoDay(countWindowEnd(season))}
              value={countDate}
              onChange={(e) => setCountDate(e.target.value)}
            />
          </label>
          <label title="With Email chosen below, CBC Scout emails each party's effort here. Area links carry it.">
            <span>Results Email</span>
            <input
              type="email"
              placeholder="results@example.com"
              value={resultsEmail}
              onChange={(e) => setResultsEmail(e.target.value)}
            />
          </label>
          <EffortShareFields
            share={effortShare}
            formUrl={formUrl}
            onShareChange={setEffortShare}
            onFormUrlChange={setFormUrl}
          />
          <div className="row-actions" style={{ alignSelf: 'flex-end' }}>
            <button type="button" className="btn-primary" onClick={() => void save()}>
              Save Info
            </button>
            <button type="button" onClick={() => setIsEditing(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="circle-info-items">
            {circle.current_year !== null && (
              <span>
                <strong>Season:</strong> {circle.current_year}
              </span>
            )}
            <span>
              <strong>Count Date:</strong> {circle.count_date || 'Not set'}
            </span>
            <span>
              <strong>Audubon leaders:</strong> {leaders && circleLeadersText(leaders)}
            </span>
            {circle.results_email && (
              <span>
                <strong>Results Email:</strong> {circle.results_email}
              </span>
            )}
            <span>
              <strong>Counters send effort by:</strong> {SHARE_SUMMARIES[circle.effort_share]}
            </span>
            {circle.audubon_url && (
              <a href={circle.audubon_url} target="_blank" rel="noreferrer">
                Audubon CBC Page &rarr;
              </a>
            )}
          </div>
          <div className="row-actions">
            <button
              type="button"
              className="btn-subtle"
              disabled={isRefreshing}
              title="Pull the count date and page link from the circle's Audubon page."
              onClick={onRefreshFromAudubon}
            >
              {isRefreshing ? 'Refreshing...' : 'Refresh from Audubon'}
            </button>
            <button
              type="button"
              className="btn-subtle"
              title="Set the count date, results email, and how counters send their effort by hand. Awaiting Results starts on the count date."
              onClick={startEditing}
            >
              Edit Circle Info
            </button>
          </div>
        </>
      )}
    </section>
  );
}

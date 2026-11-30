import { useEffect, useId, useState } from 'react';
import { Chevron } from '@birdspotter/birding-core/icons.tsx';
import { DisclosureMarker } from '@birdspotter/birding-core/DisclosureMarker.tsx';
import { describeError } from '@birdspotter/birding-core/describeError.ts';
import {
  isParticipantCount,
  pauseReason,
  steppedParticipants,
  type CountSession,
  type PauseReason,
  type TravelMode,
} from './countSession.ts';
import { resultsMailto, type ResultsEmail } from './resultsEmail.ts';
import { MODE_COLORS } from './routeLayers.ts';
import { currentMode, sessionTotals, type SessionTotals, type Stretch } from './sessionStretches.ts';
import { DISTANCE_UNIT_NAMES, type DistanceUnit } from '@birdspotter/birding-core/distanceUnit.ts';
import type { MapLook } from '@birdspotter/birding-core/settings.ts';
import {
  DISTANCE_LABELS,
  formatAmount,
  formatDistanceAmount,
  formatTime,
  gapNote,
  MODE_LABELS,
  sessionSummaryText,
  type StoppedSession,
} from './sessionSummary.ts';

const CLOCK_TICK_MS = 15_000;
export const STOP_QUESTION = 'Stop the count? Hours stop adding up, and a stopped count cannot restart.';
const OTHER_MODE: Readonly<Record<TravelMode, TravelMode>> = { foot: 'car', car: 'foot' };
const PAUSED_TEXT: Readonly<Record<PauseReason, string>> = { counter: 'Paused', 'left-area': 'Paused, left area' };

interface SessionPanelProps {
  readonly session: CountSession | null;
  readonly stretches: readonly Stretch[];
  readonly isScreenLockable: boolean;
  readonly isLocationOff: boolean;
  readonly onStart: () => void;
  readonly onStop: () => void;
  readonly onPause: () => void;
  readonly onResume: () => void;
  readonly onDiscard: () => void;
  readonly onSetMode: (stretch: Stretch, mode: TravelMode) => void;
  readonly onSetModeFromNow: (mode: TravelMode) => void;
  readonly onSetParticipants: (participants: number) => void;
  readonly setError: (message: string | null) => void;
  readonly setNotice: (message: string | null) => void;
  readonly distanceUnit: DistanceUnit;
  readonly mapLook: MapLook;
  /** Null shares through the share sheet or the clipboard. */
  readonly resultsEmail: ResultsEmail | null;
}

function elapsedText(hours: number): string {
  const minutes = Math.floor(hours * 60);
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
}

type StretchListProps = Pick<SessionPanelProps, 'stretches' | 'onSetMode' | 'distanceUnit' | 'mapLook'>;

function StretchList({ stretches, onSetMode, distanceUnit, mapLook }: StretchListProps) {
  if (stretches.length === 0) return null;
  return (
    <details className="scout-stretches birding-disclosure">
      <summary>
        <DisclosureMarker />
        Route stretches ({stretches.length})
      </summary>
      <ul>
        {stretches.map((stretch) => {
          const span = `${formatTime(stretch.startTime)} to ${formatTime(stretch.endTime)}`;
          return (
            <li key={stretch.startTime}>
              <span
                className="scout-swatch"
                data-map-look={mapLook}
                style={{ background: MODE_COLORS[stretch.mode] }}
                aria-hidden="true"
              />
              <span>
                {span}, {formatDistanceAmount(stretch.miles, distanceUnit)} {distanceUnit}{stretch.isGap && ', gap'}
              </span>
              <select
                aria-label={`Mode from ${span}`}
                value={stretch.mode}
                onChange={(event) => onSetMode(stretch, event.target.value === 'car' ? 'car' : 'foot')}
              >
                <option value="foot">{MODE_LABELS.foot}</option>
                <option value="car">{MODE_LABELS.car}</option>
              </select>
            </li>
          );
        })}
      </ul>
    </details>
  );
}

type ParticipantsFieldProps = Pick<SessionPanelProps, 'onSetParticipants'> & {
  readonly participants: number;
};

/**
 * A number with a step button on each side. Keeps the typed text, so the field can be cleared while typing, and
 * saves only a valid count. Leaving the field puts back the saved count, so the field never shows a number the
 * shared effort does not use.
 */
function ParticipantsField({ participants, onSetParticipants }: ParticipantsFieldProps) {
  const [text, setText] = useState(String(participants));
  const inputId = useId();
  const isTextValid = (candidate: string) => candidate.trim() !== '' && isParticipantCount(Number(candidate));

  function step(by: 1 | -1): void {
    const next = steppedParticipants(participants, by);
    setText(String(next));
    onSetParticipants(next);
  }

  return (
    <div className="scout-party">
      <label htmlFor={inputId}>Participants</label>
      <div className="scout-stepper">
        <button type="button" aria-label="One fewer participant" disabled={participants <= 1} onClick={() => step(-1)}>
          −
        </button>
        <input
          id={inputId}
          type="number"
          inputMode="numeric"
          step={1}
          min={1}
          value={text}
          aria-invalid={!isTextValid(text)}
          onChange={(event) => {
            const next = event.target.value;
            setText(next);
            if (isTextValid(next)) onSetParticipants(Number(next));
          }}
          onBlur={() => setText(String(participants))}
        />
        <button type="button" aria-label="One more participant" onClick={() => step(1)}>
          +
        </button>
      </div>
    </div>
  );
}

interface TotalsTableProps {
  readonly totals: SessionTotals;
  readonly distanceUnit: DistanceUnit;
}

function TotalsTable({ totals, distanceUnit }: TotalsTableProps) {
  return (
    <table className="scout-totals">
      <thead>
        <tr>
          <th scope="col" />
          <th scope="col">Hours</th>
          <th scope="col">{DISTANCE_LABELS[distanceUnit]}</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <th scope="row">{MODE_LABELS.car}</th>
          <td>{formatAmount(totals.carHours)}</td>
          <td>{formatDistanceAmount(totals.carMiles, distanceUnit)}</td>
        </tr>
        <tr>
          <th scope="row">{MODE_LABELS.foot}</th>
          <td>{formatAmount(totals.footHours)}</td>
          <td>{formatDistanceAmount(totals.footMiles, distanceUnit)}</td>
        </tr>
      </tbody>
    </table>
  );
}

/** @returns the current time, updated on a timer while the count runs so the elapsed time moves */
function useClock(isTicking: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!isTicking) return;
    const timer = window.setInterval(() => setNow(Date.now()), CLOCK_TICK_MS);
    return () => window.clearInterval(timer);
  }, [isTicking]);
  return now;
}

interface DetailsToggleProps {
  readonly isOpen: boolean;
  readonly detailsId: string;
  readonly onToggle: () => void;
}

function DetailsToggle({ isOpen, detailsId, onToggle }: DetailsToggleProps) {
  return (
    <button
      type="button"
      className="scout-details-toggle"
      aria-label="Count details"
      title="Count details"
      aria-expanded={isOpen}
      aria-controls={detailsId}
      onClick={onToggle}
    >
      <Chevron direction={isOpen ? 'left' : 'right'} />
    </button>
  );
}

interface StatTileProps {
  readonly label: string;
  readonly value: string;
}

function StatTile({ label, value }: StatTileProps) {
  return (
    <p className="scout-stat-tile">
      <span className="scout-stat-label">{label}</span>{' '}
      <span className="scout-stat-value">{value}</span>
    </p>
  );
}

type RunningCountProps = SessionPanelProps & {
  readonly session: CountSession;
  readonly totals: SessionTotals;
  readonly now: number;
};

/** The running count as one bar; its details show only when asked for. */
function RunningCount(props: RunningCountProps) {
  const { session, totals, now, stretches, isScreenLockable, isLocationOff, onStop, onPause, onResume } = props;
  const { onSetMode, onSetModeFromNow, onSetParticipants, distanceUnit, mapLook } = props;
  const [isOpen, setIsOpen] = useState(false);
  const detailsId = useId();
  const reason = pauseReason(session);
  const isCountPaused = reason !== null;
  const mode = currentMode(session, stretches, now);
  const otherMode = OTHER_MODE[mode];
  return (
    <section className="scout-session" aria-label="Count" data-paused={isCountPaused}>
      <div className="scout-bar">
        <div className="scout-count-live" role="status">
          <p className="scout-count-state">{reason ? PAUSED_TEXT[reason] : 'Counting'}</p>
          <div className="scout-stat-tiles">
            <StatTile label="Time" value={elapsedText(totals.totalHours)} />
            <StatTile
              label={DISTANCE_LABELS[distanceUnit]}
              value={formatDistanceAmount(totals.footMiles + totals.carMiles, distanceUnit)}
            />
          </div>
        </div>
        <DetailsToggle isOpen={isOpen} detailsId={detailsId} onToggle={() => setIsOpen(!isOpen)} />
        <div className="scout-bar-controls">
          <button
            type="button"
            aria-label={`${MODE_LABELS[mode]}. Tap for ${MODE_LABELS[otherMode].toLowerCase()} from now on`}
            onClick={() => onSetModeFromNow(otherMode)}
          >
            {MODE_LABELS[mode]}
          </button>
          <button type="button" onClick={isCountPaused ? onResume : onPause}>
            {isCountPaused ? 'Resume' : 'Pause'}
          </button>
          <button
            type="button"
            className="birding-button-danger"
            onClick={() => {
              if (window.confirm(STOP_QUESTION)) onStop();
            }}
          >
            Stop
          </button>
        </div>
      </div>
      <div id={detailsId} className="scout-session-details" hidden={!isOpen}>
        {isLocationOff && <p>Recording paused: location is off. Tap the location button on the map to resume.</p>}
        {isScreenLockable && <p>This browser cannot keep the screen on. Recording pauses while the screen is locked.</p>}
        <ParticipantsField
          key={session.startTime}
          participants={session.participants}
          onSetParticipants={onSetParticipants}
        />
        <StretchList stretches={stretches} onSetMode={onSetMode} distanceUnit={distanceUnit} mapLook={mapLook} />
      </div>
    </section>
  );
}

type StoppedCountProps = SessionPanelProps & {
  readonly session: StoppedSession;
  readonly totals: SessionTotals;
};

/** The stopped count's effort as one bar; it shows only when asked for, so the map stays in view. */
function StoppedCount(props: StoppedCountProps) {
  const { session, totals, stretches, onStart, onDiscard, onSetMode, onSetParticipants } = props;
  const { setError, setNotice, distanceUnit, mapLook, resultsEmail } = props;
  const [isOpen, setIsOpen] = useState(false);
  const detailsId = useId();

  function totalsText(): string {
    // iOS may not blur a field on tap, so an invalid entry would stay on screen beside the saved value that is sent.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    return sessionSummaryText(session, totals, distanceUnit);
  }

  function handleEmail(email: ResultsEmail): void {
    window.location.href = resultsMailto(email, totalsText());
  }

  async function handleShare(): Promise<void> {
    const text = totalsText();
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ title: 'Count effort', text });
        return;
      }
      await navigator.clipboard.writeText(text);
      setNotice('Effort copied. Paste it into a message to your compiler.');
    } catch (err) {
      // Closing the share sheet is not an error.
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setError(`Could not share the effort: ${describeError(err)}`);
    }
  }

  function handleNew(): void {
    if (window.confirm('Start a new count? This effort is removed from this phone.')) onStart();
  }

  function handleDiscard(): void {
    if (window.confirm('Remove this effort from this phone?')) onDiscard();
  }

  return (
    <section className="scout-session" aria-label="Count">
      <div className="scout-bar">
        <h2 className="scout-bar-status">
          Count effort, {formatTime(session.startTime)} to {formatTime(session.stopTime)}
        </h2>
        <DetailsToggle isOpen={isOpen} detailsId={detailsId} onToggle={() => setIsOpen(!isOpen)} />
      </div>
      <div id={detailsId} className="scout-session-details" hidden={!isOpen}>
        <TotalsTable totals={totals} distanceUnit={distanceUnit} />
        {totals.gapMiles > 0 && <p>{gapNote(totals.gapMiles, distanceUnit)}</p>}
        <ParticipantsField
          key={session.startTime}
          participants={session.participants}
          onSetParticipants={onSetParticipants}
        />
        <div className="scout-actions">
          {resultsEmail ? (
            <>
              <button type="button" onClick={() => handleEmail(resultsEmail)}>
                Share effort
              </button>
              <button type="button" onClick={() => void handleShare()}>
                Share another way
              </button>
            </>
          ) : (
            <button type="button" onClick={() => void handleShare()}>
              Share effort
            </button>
          )}
          <button type="button" onClick={handleNew}>
            New count
          </button>
          <button type="button" className="birding-button-danger" onClick={handleDiscard}>
            Remove
          </button>
        </div>
        <StretchList stretches={stretches} onSetMode={onSetMode} distanceUnit={distanceUnit} mapLook={mapLook} />
      </div>
    </section>
  );
}

export function SessionPanel(props: SessionPanelProps) {
  const { session, stretches, onStart, distanceUnit } = props;
  const now = useClock(session !== null && session.stopTime === null);

  if (!session) {
    return (
      <section className="scout-session" aria-label="Count">
        <div className="scout-actions">
          <button type="button" className="birding-button-primary" onClick={onStart}>
            Start count
          </button>
        </div>
        <p>
          Records your party's hours and {DISTANCE_UNIT_NAMES[distanceUnit]} by vehicle and by foot while CBC Scout is
          open.
        </p>
      </section>
    );
  }

  const totals = sessionTotals(session, stretches, now);
  if (session.stopTime === null) return <RunningCount {...props} session={session} totals={totals} now={now} />;
  return <StoppedCount {...props} session={{ ...session, stopTime: session.stopTime }} totals={totals} />;
}

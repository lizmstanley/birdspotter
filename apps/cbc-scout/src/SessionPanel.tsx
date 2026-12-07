import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react';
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
  type TypedEffort,
} from './countSession.ts';
import { countDetailsKey } from './countDetails.ts';
import { blankEffortFields, dateFieldValue, readTypedEffort, type TypedEffortFields } from './typedEffort.ts';
import { effortFormUrl, type CountEffortShare } from './countEffortShare.ts';
import { resultsMailto, type ResultsEmail } from './resultsEmail.ts';
import { MODE_COLORS } from './routeLayers.ts';
import { currentMode, sessionTotals, type SessionTotals, type Stretch } from './sessionStretches.ts';
import { DISTANCE_UNIT_NAMES, type DistanceUnit } from '@birdspotter/birding-core/distanceUnit.ts';
import type { MapLayout } from '@birdspotter/birding-core/mapLayout.ts';
import type { MapLook } from '@birdspotter/birding-core/settings.ts';
import {
  DISTANCE_LABELS,
  formatAmount,
  formatDate,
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
  /** Off leaves only the lists, with no count bar or details. */
  readonly isEffortTrackingOn: boolean;
  readonly session: CountSession | null;
  readonly stretches: readonly Stretch[];
  readonly isScreenLockable: boolean;
  readonly isLocationOff: boolean;
  readonly onStart: () => void;
  readonly onSaveTyped: (effort: TypedEffort) => void;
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
  readonly effortShare: CountEffortShare;
  readonly layout: MapLayout;
  /** The Sightings, Hotspots, and Notes lists. Open details take their room, so the map keeps its size. */
  readonly lists: ReactNode;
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

interface DetailsView {
  readonly id: string;
  readonly isOpen: boolean;
  readonly onToggle: () => void;
}

function DetailsToggle({ id, isOpen, onToggle }: DetailsView) {
  return (
    <button
      type="button"
      className="scout-details-toggle"
      aria-label="Count details"
      title="Count details"
      aria-expanded={isOpen}
      aria-controls={id}
      onClick={onToggle}
    >
      <Chevron direction={isOpen ? 'left' : 'right'} />
    </button>
  );
}

interface CountDetailsProps {
  readonly details: DetailsView;
  readonly isPaused: boolean;
  readonly children: ReactNode;
}

function CountDetails({ details, isPaused, children }: CountDetailsProps) {
  return (
    <section
      id={details.id}
      className="scout-session-details"
      aria-label="Count details"
      hidden={!details.isOpen}
      data-paused={isPaused}
    >
      {children}
    </section>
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
  readonly details: DetailsView;
};

/** The running count as one bar. */
function RunningBar(props: RunningCountProps) {
  const { session, totals, now, stretches, details, onStop, onPause, onResume, onSetModeFromNow, distanceUnit } = props;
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
        <DetailsToggle {...details} />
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
    </section>
  );
}

function RunningDetails(props: RunningCountProps) {
  const { session, stretches, details, isScreenLockable, isLocationOff } = props;
  const { onSetMode, onSetParticipants, distanceUnit, mapLook } = props;
  return (
    <CountDetails details={details} isPaused={pauseReason(session) !== null}>
      {isLocationOff && <p>Recording paused: location is off. Tap the location button on the map to resume.</p>}
      {isScreenLockable && <p>This browser cannot keep the screen on. Recording pauses while the screen is locked.</p>}
      <ParticipantsField
        key={session.startTime}
        participants={session.participants}
        onSetParticipants={onSetParticipants}
      />
      <StretchList stretches={stretches} onSetMode={onSetMode} distanceUnit={distanceUnit} mapLook={mapLook} />
    </CountDetails>
  );
}

type StoppedCountProps = SessionPanelProps & {
  readonly session: StoppedSession;
  readonly totals: SessionTotals;
  readonly details: DetailsView;
};

/** The stopped count as one bar; its effort shows in the details. */
function StoppedBar({ session, details }: StoppedCountProps) {
  return (
    <section className="scout-session" aria-label="Count">
      <div className="scout-bar">
        <h2 className="scout-bar-status">
          Count effort, {formatDate(session.startTime)}, {formatTime(session.startTime)} to{' '}
          {formatTime(session.stopTime)}
        </h2>
        <DetailsToggle {...details} />
      </div>
    </section>
  );
}

interface ShareButtonsProps {
  readonly share: CountEffortShare;
  readonly formUrl: (url: string) => string;
  readonly onEmail: (email: ResultsEmail) => void;
  readonly onShare: () => void;
}

function ShareButtons({ share, formUrl, onEmail, onShare }: ShareButtonsProps) {
  if (share.kind === 'none') return null;
  if (share.kind === 'form') {
    return (
      // A link, not window.open, so an installed app opens the form in the phone's browser.
      <a className="scout-link-button" href={formUrl(share.url)} target="_blank" rel="noopener noreferrer">
        Share effort
      </a>
    );
  }
  const { email } = share;
  if (!email) {
    return (
      <button type="button" onClick={onShare}>
        Share effort
      </button>
    );
  }
  return (
    <>
      <button type="button" onClick={() => onEmail(email)}>
        Share effort
      </button>
      <button type="button" onClick={onShare}>
        Share another way
      </button>
    </>
  );
}

function StoppedDetails(props: StoppedCountProps) {
  const { session, totals, stretches, details, onStart, onDiscard, onSetMode, onSetParticipants } = props;
  const { setError, setNotice, distanceUnit, mapLook, effortShare } = props;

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
    <CountDetails details={details} isPaused={false}>
      {session.areaName && <p>{session.areaName}</p>}
      <TotalsTable totals={totals} distanceUnit={distanceUnit} />
      {totals.gapMiles > 0 && <p>{gapNote(totals.gapMiles, distanceUnit)}</p>}
      <ParticipantsField
        key={session.startTime}
        participants={session.participants}
        onSetParticipants={onSetParticipants}
      />
      <div className="scout-actions">
        <ShareButtons
          share={effortShare}
          formUrl={(url) => effortFormUrl(url, session, totals)}
          onEmail={handleEmail}
          onShare={() => void handleShare()}
        />
        <button type="button" onClick={handleNew}>
          New count
        </button>
        <button type="button" className="birding-button-danger" onClick={handleDiscard}>
          Remove
        </button>
      </div>
      <StretchList stretches={stretches} onSetMode={onSetMode} distanceUnit={distanceUnit} mapLook={mapLook} />
    </CountDetails>
  );
}

type FieldName = keyof TypedEffortFields;

interface EffortFieldProps {
  readonly label: string;
  readonly name: FieldName;
  readonly fields: TypedEffortFields;
  readonly onChange: (name: FieldName, value: string) => void;
  readonly type?: 'date' | 'time' | 'text';
  readonly inputMode?: 'numeric' | 'decimal';
}

function EffortField({ label, name, fields, onChange, type = 'text', inputMode }: EffortFieldProps) {
  const inputId = useId();
  return (
    <div className="scout-effort-field">
      <label htmlFor={inputId}>{label}</label>
      <input
        id={inputId}
        type={type}
        inputMode={inputMode}
        placeholder={inputMode === 'decimal' ? '0' : undefined}
        value={fields[name]}
        onChange={(event) => onChange(name, event.target.value)}
      />
    </div>
  );
}

type TypedEffortFormProps = Pick<SessionPanelProps, 'onSaveTyped' | 'distanceUnit'> & {
  readonly onCancel: () => void;
};

/** The effort typed in by hand, such as from the party's eBird checklists; nothing is recorded. */
function TypedEffortForm({ onSaveTyped, onCancel, distanceUnit }: TypedEffortFormProps) {
  const [fields, setFields] = useState(() => blankEffortFields(dateFieldValue(Date.now())));
  const [problem, setProblem] = useState<string | null>(null);
  // A Settings change while the form is open must not change what the typed distances mean.
  const [unit] = useState(distanceUnit);
  const label = DISTANCE_LABELS[unit];
  const byCar = MODE_LABELS.car.toLowerCase();
  const byFoot = MODE_LABELS.foot.toLowerCase();

  function setField(name: FieldName, value: string): void {
    setFields((current) => ({ ...current, [name]: value }));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const read = readTypedEffort(fields, unit);
    if (read.status === 'invalid') setProblem(read.problem);
    else onSaveTyped(read.effort);
  }

  const field = { fields, onChange: setField };
  return (
    <section className="scout-session" aria-label="Count">
      <form className="scout-effort-form" onSubmit={handleSubmit} noValidate>
        <h2>Type in effort</h2>
        <EffortField {...field} label="Date" name="date" type="date" />
        <EffortField {...field} label="Start time" name="startTime" type="time" />
        <EffortField {...field} label="Stop time" name="stopTime" type="time" />
        <EffortField {...field} label="Participants" name="participants" inputMode="numeric" />
        <EffortField {...field} label={`Hours ${byCar}`} name="carHours" inputMode="decimal" />
        <EffortField {...field} label={`Hours ${byFoot}`} name="footHours" inputMode="decimal" />
        <EffortField {...field} label={`${label} ${byCar}`} name="carDistance" inputMode="decimal" />
        <EffortField {...field} label={`${label} ${byFoot}`} name="footDistance" inputMode="decimal" />
        {problem && (
          <p className="scout-effort-problem" role="alert">
            {problem}
          </p>
        )}
        <div className="scout-actions">
          <button type="submit" className="birding-button-primary">
            Save
          </button>
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
    </section>
  );
}

type NoCountProps = Pick<SessionPanelProps, 'onStart' | 'onSaveTyped' | 'distanceUnit'>;

function NoCount({ onStart, onSaveTyped, distanceUnit }: NoCountProps) {
  const [isTyping, setIsTyping] = useState(false);
  const unitName = DISTANCE_UNIT_NAMES[distanceUnit];
  if (isTyping) {
    return <TypedEffortForm onSaveTyped={onSaveTyped} onCancel={() => setIsTyping(false)} distanceUnit={distanceUnit} />;
  }
  return (
    <section className="scout-session" aria-label="Count">
      <div className="scout-actions">
        <button type="button" className="birding-button-primary" onClick={onStart}>
          Start count
        </button>
        <button type="button" onClick={() => setIsTyping(true)}>
          Type in effort
        </button>
      </div>
      <p>
        <strong className="scout-experimental">Experimental</strong> Keep a backup too, such as an eBird checklist
        with tracking on or notes on paper.
      </p>
      <p>
        <strong>Start count</strong> records your party's hours and {unitName} by vehicle and by foot while CBC Scout
        is open. <strong>Type in effort</strong> takes them by hand, such as from your eBird checklists, and records
        nothing.
      </p>
    </section>
  );
}

interface CountParts {
  readonly bar: ReactNode;
  readonly details: ReactNode;
}

function countParts(props: SessionPanelProps, now: number, details: DetailsView): CountParts {
  const { session, stretches, onStart, onSaveTyped, distanceUnit } = props;
  if (!session) {
    return { bar: <NoCount onStart={onStart} onSaveTyped={onSaveTyped} distanceUnit={distanceUnit} />, details: null };
  }
  const totals = sessionTotals(session, stretches, now);
  if (session.stopTime === null) {
    const running = { ...props, session, totals, now, details };
    return { bar: <RunningBar {...running} />, details: <RunningDetails {...running} /> };
  }
  const stopped = { ...props, session: { ...session, stopTime: session.stopTime }, totals, details };
  return { bar: <StoppedBar {...stopped} />, details: <StoppedDetails {...stopped} /> };
}

/**
 * The count bar, then the lists with the count's details over them. The lists stay at the same place in the tree
 * whatever the count's state, so their tab and scroll survive starting, stopping, and opening the details.
 */
export function SessionPanel(props: SessionPanelProps) {
  const { isEffortTrackingOn, session, layout, lists } = props;
  const now = useClock(isEffortTrackingOn && session !== null && session.stopTime === null);
  const detailsId = useId();
  const [openDetailsKey, setOpenDetailsKey] = useState<string | null>(null);
  const detailsKey = countDetailsKey(session);
  const isOpen = isEffortTrackingOn && detailsKey !== null && detailsKey === openDetailsKey;
  const details: DetailsView = { id: detailsId, isOpen, onToggle: () => setOpenDetailsKey(isOpen ? null : detailsKey) };
  const parts = isEffortTrackingOn ? countParts(props, now, details) : { bar: null, details: null };
  return (
    <>
      {parts.bar}
      <div className="scout-under-bar" data-layout={layout} data-covered={isOpen}>
        <div className="scout-lists">{lists}</div>
        {parts.details}
      </div>
    </>
  );
}

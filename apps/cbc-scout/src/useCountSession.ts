import { useEffect, useRef, useState } from 'react';
import type { GeolocateControl } from 'maplibre-gl';
import {
  isRecording,
  pauseSession,
  readCountSession,
  resumeSession,
  startSession,
  stopSession,
  typedSession,
  withBreak,
  withCorrection,
  withCountingOutside,
  withFix,
  withModeFrom,
  withParticipants,
  writeCountSession,
  type CountSession,
  type SessionArea,
  type TravelMode,
  type TypedEffort,
} from './countSession.ts';
import type { KeyValueStorage } from '@birdspotter/birding-core/storage.ts';
import { keepScreenOn } from '@birdspotter/birding-core/screenWakeLock.ts';
import { recordFromLocationControl } from './sessionRecording.ts';
import type { Stretch } from './sessionStretches.ts';

export const SESSION_UNREADABLE_MESSAGE = 'CBC Scout could not read the saved count, so it was cleared.';
export const SESSION_NOT_SAVED_MESSAGE =
  'Your browser is not letting CBC Scout save. This count is lost if CBC Scout closes.';

interface CountSessionOptions {
  readonly control: GeolocateControl | null;
  readonly storage: KeyValueStorage | null;
  readonly setError: (message: string | null) => void;
}

interface RestoredSession {
  readonly session: CountSession | null;
  readonly isUnreadable: boolean;
}

function restoreSession(storage: KeyValueStorage | null): RestoredSession {
  if (!storage) return { session: null, isUnreadable: false };
  try {
    const read = readCountSession(storage);
    if (read.status !== 'found') return { session: null, isUnreadable: read.status === 'unreadable' };
    // The app closed while the count ran, so recording stopped until now.
    return { session: withBreak(read.session), isUnreadable: false };
  } catch {
    return { session: null, isUnreadable: false };
  }
}

/** The count session: restored on start, saved on every change, and recorded from the map's location watch while it runs and is not paused. */
export function useCountSession({ control, storage, setError }: CountSessionOptions) {
  const [restored] = useState(() => restoreSession(storage));
  const [session, setSession] = useState(restored.session);
  const [isScreenLockable, setIsScreenLockable] = useState(false);
  const hasWarnedUnsavedRef = useRef(false);
  const isSessionRecording = isRecording(session);

  useEffect(() => {
    if (restored.isUnreadable) setError(SESSION_UNREADABLE_MESSAGE);
  }, [restored, setError]);

  useEffect(() => {
    const isSaved = storage !== null && writeCountSession(storage, session);
    if (isSaved) hasWarnedUnsavedRef.current = false;
    if (isSaved || !session || hasWarnedUnsavedRef.current) return;
    hasWarnedUnsavedRef.current = true;
    setError(SESSION_NOT_SAVED_MESSAGE);
  }, [session, storage, setError]);

  useEffect(() => {
    if (!control || !isSessionRecording) return;
    return recordFromLocationControl(
      control,
      (fix) => setSession((current) => current && withFix(current, fix)),
      () => setSession((current) => current && withBreak(current))
    );
  }, [control, isSessionRecording]);

  useEffect(() => {
    if (!isSessionRecording) return;
    return keepScreenOn(() => setIsScreenLockable(true));
  }, [isSessionRecording]);

  return {
    session,
    isScreenLockable: isSessionRecording && isScreenLockable,
    /** @param isOutside the counter starts outside the area, so being found outside later does not pause */
    start: (area: SessionArea | null, isOutside: boolean) => {
      setIsScreenLockable(false);
      setSession(withCountingOutside(startSession(Date.now(), area), isOutside));
    },
    saveTyped: (effort: TypedEffort, area: SessionArea | null) => setSession(typedSession(effort, area)),
    stop: () => setSession((current) => current && stopSession(current, Date.now())),
    pause: () => setSession((current) => current && pauseSession(current, Date.now())),
    /** @param since the first fix outside the area; what was recorded from then on is dropped */
    pauseOnLeave: (since: number) => setSession((current) => current && pauseSession(current, since, 'left-area')),
    resume: () => setSession((current) => current && resumeSession(current, Date.now())),
    resumeOutside: () =>
      setSession((current) => current && withCountingOutside(resumeSession(current, Date.now()), true)),
    endCountingOutside: () => setSession((current) => current && withCountingOutside(current, false)),
    discard: () => setSession(null),
    setParticipants: (participants: number) =>
      setSession((current) => current && withParticipants(current, participants)),
    setModeFromNow: (mode: TravelMode) => setSession((current) => current && withModeFrom(current, Date.now(), mode)),
    setStretchMode: (stretch: Stretch, mode: TravelMode) =>
      setSession(
        (current) => current && withCorrection(current, { from: stretch.startTime, to: stretch.endTime, mode })
      ),
  };
}

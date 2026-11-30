import { useEffect, useId, useRef } from 'react';
import type { AreaPausePrompt } from './areaPause.ts';

interface AreaPauseAlertProps {
  readonly prompt: AreaPausePrompt;
  readonly onKeepPaused: () => void;
  readonly onResume: () => void;
  readonly onStop: () => void;
}

/** Covers the screen, so a counter glancing at the phone sees the count is paused. */
export function AreaPauseAlert({ prompt, onKeepPaused, onResume, onStop }: AreaPauseAlertProps) {
  const titleId = useId();
  const firstRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    firstRef.current?.focus();
  }, [prompt]);

  const isBack = prompt === 'back';
  return (
    <div className="scout-alert" role="alertdialog" aria-modal="true" aria-labelledby={titleId}>
      <h2 id={titleId}>{isBack ? 'You are back in your area.' : 'You left your area. Your count is paused.'}</h2>
      <p>
        {isBack
          ? 'Resume the count? Hours and distance add up again from now.'
          : 'Hours and distance stopped adding up when you left.'}
      </p>
      <div className="scout-alert-actions">
        {isBack ? (
          <>
            <button ref={firstRef} type="button" className="birding-button-primary" onClick={onResume}>
              Resume
            </button>
            <button type="button" onClick={onKeepPaused}>
              Keep paused
            </button>
          </>
        ) : (
          <>
            <button ref={firstRef} type="button" onClick={onKeepPaused}>
              Keep paused
            </button>
            <button type="button" className="birding-button-danger" onClick={onStop}>
              Stop count
            </button>
          </>
        )}
      </div>
    </div>
  );
}

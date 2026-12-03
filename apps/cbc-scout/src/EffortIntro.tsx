import { useEffect, useId, useRef } from 'react';

interface EffortIntroProps {
  readonly onKeep: () => void;
  readonly onTurnOff: () => void;
}

/** Shown once, before the counter first sees the count bar, so they know to keep a backup of their effort. */
export function EffortIntro({ onKeep, onTurnOff }: EffortIntroProps) {
  const titleId = useId();
  const firstRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    firstRef.current?.focus();
  }, []);

  return (
    <div className="scout-alert" role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <h2 id={titleId}>Effort tracking is experimental</h2>
      <p>
        CBC Scout can record your party&apos;s hours and distance and share them with your compiler. It is still being
        tested. Please use it, and also keep a backup, such as an eBird checklist with tracking on or notes on paper.
      </p>
      <p>You can turn it on or off any time in Settings.</p>
      <div className="scout-alert-actions">
        <button ref={firstRef} type="button" className="birding-button-primary" onClick={onKeep}>
          Use effort tracking
        </button>
        <button type="button" onClick={onTurnOff}>
          Turn it off
        </button>
      </div>
    </div>
  );
}

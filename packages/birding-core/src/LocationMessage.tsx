import { useState } from 'react';
import { DisclosureMarker } from './DisclosureMarker.tsx';
import { DismissibleMessage } from './DismissibleMessage.tsx';
import type { LocationProblem } from './locationHelp.ts';

interface LocationMessageProps {
  readonly problem: LocationProblem;
  readonly className: string;
}

/**
 * The location problem in one line, with its steps behind a disclosure. Closing hides it while the same problem
 * stands. The app unmounts this once location works, so the next failure shows again.
 */
export function LocationMessage({ problem, className }: LocationMessageProps) {
  const [dismissed, setDismissed] = useState<LocationProblem | null>(null);
  if (problem === dismissed) return null;

  return (
    <DismissibleMessage className={className} onDismiss={() => setDismissed(problem)}>
      {problem.steps === null ? (
        problem.text
      ) : (
        <details className="birding-disclosure">
          <summary>
            <DisclosureMarker />
            <span>{problem.text} How to turn it on</span>
          </summary>
          <p>{problem.steps}</p>
        </details>
      )}
    </DismissibleMessage>
  );
}

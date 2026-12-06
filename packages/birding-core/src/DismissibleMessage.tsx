import type { ReactNode } from 'react';
import { CloseIcon } from './icons.tsx';

interface DismissibleMessageProps {
  /** The app's classes for this message's padding and colors. */
  readonly className: string;
  readonly onDismiss: () => void;
  readonly children: ReactNode;
}

/** A `status` line with a close button, so a message the person has read stops taking room from the map. */
export function DismissibleMessage({ className, onDismiss, children }: DismissibleMessageProps) {
  return (
    <div className={`birding-message ${className}`} role="status">
      <div className="birding-message-body">{children}</div>
      <button type="button" className="birding-icon-button birding-message-close" aria-label="Close" onClick={onDismiss}>
        <CloseIcon />
      </button>
    </div>
  );
}

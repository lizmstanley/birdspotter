import { Children, type ReactNode } from 'react';
import { EmptyListIcon } from './icons.tsx';

interface EmptyStateProps {
  /** Why the list is empty. */
  readonly text: string;
  /** Buttons and lines that offer a next step; nothing to show the icon and the reason alone. */
  readonly children?: ReactNode;
}

export function EmptyState({ text, children }: EmptyStateProps) {
  return (
    <div className="birding-empty">
      <EmptyListIcon />
      <p>{text}</p>
      {Children.toArray(children).length > 0 && <div className="birding-empty-steps">{children}</div>}
    </div>
  );
}

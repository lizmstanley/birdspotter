import type { ReactNode } from 'react';

interface EbirdKeyNeededProps {
  /** What needs the key, and what works without one. */
  readonly text: string;
  readonly onAddKey: () => void;
  /** The app's other ways forward, after Add eBird key. */
  readonly children?: ReactNode;
}

/** Says what an eBird key would add, with Add eBird key, where the eBird data would be. */
export function EbirdKeyNeeded({ text, onAddKey, children }: EbirdKeyNeededProps) {
  return (
    <div className="birding-key-needed">
      <p>{text}</p>
      <div className="birding-key-needed-actions">
        <button type="button" className="birding-button-primary" onClick={onAddKey}>
          Add eBird key
        </button>
        {children}
      </div>
    </div>
  );
}

/** The key prompt as a tab's whole panel. */
export function EbirdKeyNeededPanel(props: EbirdKeyNeededProps) {
  return (
    <section className="birding-panel" aria-label="eBird key needed">
      <EbirdKeyNeeded {...props} />
    </section>
  );
}

import { useState } from 'react';
import { EbirdKeyForm } from '@birdspotter/birding-core/EbirdKeyForm.tsx';
import { BIRDSPOTTER } from './appIdentity.ts';
import { KEY_ADDS_TEXT, NO_SIGHTINGS_TEXT } from './keyPrompt.ts';

interface FirstRunScreenProps {
  readonly isInatShown: boolean;
  readonly onInatShownChange: (isInatShown: boolean) => void;
  readonly onSaveKey: (key: string, isChecked: boolean) => void;
  readonly onContinue: () => void;
  readonly onHelp: () => void;
}

/** What shows on the first open: iNaturalist sightings on or off, an optional eBird key, then Continue. */
export function FirstRunScreen({ isInatShown, onInatShownChange, onSaveKey, onContinue, onHelp }: FirstRunScreenProps) {
  // Continue would drop a key still in the box, so it waits until the key is saved or the box is cleared.
  const [hasUnsavedKey, setHasUnsavedKey] = useState(false);
  return (
    <div className="birdspotter-first-run">
      <h1>{BIRDSPOTTER.name}</h1>
      <section aria-labelledby="first-run-inat">
        <h2 id="first-run-inat">iNaturalist sightings</h2>
        <label className="birdspotter-switch">
          <input
            type="checkbox"
            role="switch"
            checked={isInatShown}
            onChange={(event) => onInatShownChange(event.target.checked)}
          />
          Show iNaturalist sightings
        </label>
        <p>The phone sends iNaturalist your location or the place you pick, and the days back. No account needed.</p>
      </section>
      <section aria-labelledby="first-run-key">
        <h2 id="first-run-key">eBird key (optional)</h2>
        <p>{KEY_ADDS_TEXT}</p>
        <EbirdKeyForm
          appName={BIRDSPOTTER.name}
          device="phone"
          savedKey=""
          onSave={onSaveKey}
          onDraftChange={(draft) => setHasUnsavedKey(draft.trim() !== '')}
        />
      </section>
      {!isInatShown && (
        <p className="birdspotter-first-run-warning" role="status">
          {NO_SIGHTINGS_TEXT}
        </p>
      )}
      <button type="button" className="birding-button-primary" disabled={hasUnsavedKey} onClick={onContinue}>
        Continue
      </button>
      {hasUnsavedKey && <p role="status">Save the key first, or clear the box to continue without one.</p>}
      <p>
        <button type="button" className="birdspotter-link-button" onClick={onHelp}>
          How {BIRDSPOTTER.name} works
        </button>
      </p>
    </div>
  );
}

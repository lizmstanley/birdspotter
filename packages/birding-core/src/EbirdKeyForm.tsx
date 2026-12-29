import { useEffect, useRef, useState, type FormEvent } from 'react';
import { canReadClipboard, readClipboardText } from './clipboard.ts';
import {
  checkEbirdKey,
  EBIRD_TERMS_URL,
  ebirdKeyRequestUrl,
  isSendableEbirdKey,
  UNSENDABLE_KEY_TEXT,
} from './ebird.ts';

const REJECTED_KEY_TEXT = "eBird didn't accept that key. Copy the key again from eBird and put it here.";

type KeyProblem = 'unsendable' | 'rejected';

const KEY_PROBLEM_TEXT: Readonly<Record<KeyProblem, string>> = {
  unsendable: UNSENDABLE_KEY_TEXT,
  rejected: REJECTED_KEY_TEXT,
};

interface EbirdKeyFormProps {
  readonly appName: string;
  /** What the app runs on, named where the form says the key stays on it. */
  readonly device: 'phone' | 'computer';
  /** The saved key, or empty when there is none. */
  readonly savedKey: string;
  /** @param isChecked false when eBird could not check the key, so it is saved unchecked */
  readonly onSave: (key: string, isChecked: boolean) => void;
  /** Hears each change to the key box, so a screen with another way out can keep an unsaved key from being dropped. */
  readonly onDraftChange?: (draft: string) => void;
}

export function EbirdKeyForm({ appName, device, savedKey, onSave, onDraftChange }: EbirdKeyFormProps) {
  const [draft, setDraft] = useState(savedKey);
  const [problem, setProblem] = useState<KeyProblem | null>(null);
  const [pasteHint, setPasteHint] = useState<string | null>(null);
  const [busy, setBusy] = useState<'pasting' | 'checking' | null>(null);
  const isOpen = useRef(true);
  const isChanged = draft.trim() !== savedKey;
  const canPaste = canReadClipboard();

  useEffect(() => {
    isOpen.current = true;
    return () => {
      isOpen.current = false;
    };
  }, []);

  function changeDraft(text: string) {
    setDraft(text);
    onDraftChange?.(text);
  }

  async function save(key: string) {
    if (!isSendableEbirdKey(key)) {
      setBusy(null);
      setProblem('unsendable');
      return;
    }
    setBusy('checking');
    const check = await checkEbirdKey(key);
    // A user who left the screen during the check chose not to save.
    if (!isOpen.current) return;
    setBusy(null);
    if (check === 'rejected') {
      setProblem('rejected');
      return;
    }
    onSave(key, check === 'accepted');
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void save(draft);
  }

  async function handlePaste() {
    setBusy('pasting');
    const text = await readClipboardText();
    if (!isOpen.current) return;
    if (!text?.trim()) {
      setBusy(null);
      setPasteHint(`${appName} could not read a key from the clipboard. Paste it into the box instead.`);
      return;
    }
    changeDraft(text);
    setProblem(null);
    setPasteHint(null);
    await save(text);
  }

  return (
    <form className="birding-key" onSubmit={handleSubmit}>
      <p>
        {appName} uses your own free eBird key. It takes about a minute to get. The key stays on this {device} and is
        sent only to eBird.
      </p>
      <ol className="birding-key-steps">
        <li>
          <a className="birding-key-get birding-button-primary" href={ebirdKeyRequestUrl(appName)} target="_blank" rel="noreferrer">
            Get your free eBird key
          </a>
          <p>
            Sign in or create a free eBird account. The form is already filled in for you.{' '}
            <strong>All you have to do is press Submit Request</strong>, then copy the key eBird shows.
          </p>
          <p>
            Submitting accepts eBird&apos;s{' '}
            <a href={EBIRD_TERMS_URL} target="_blank" rel="noreferrer">
              Terms of Use
            </a>
            . If the form is blank after you sign in, come back here and use the button again.
          </p>
        </li>
        <li>
          <label htmlFor="ebird-key">Put your key here</label>
          {canPaste && (
            <button type="button" className="birding-button-primary" disabled={busy !== null} onClick={() => void handlePaste()}>
              Paste key
            </button>
          )}
          <input
            id="ebird-key"
            type="text"
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            readOnly={busy !== null}
            value={draft}
            aria-invalid={problem !== null}
            aria-describedby={problem ? 'ebird-key-error' : undefined}
            onChange={(event) => {
              changeDraft(event.target.value);
              setProblem(null);
              setPasteHint(null);
            }}
          />
          {pasteHint && <p>{pasteHint}</p>}
          {problem && (
            <p id="ebird-key-error" className="birding-key-error" role="alert">
              {KEY_PROBLEM_TEXT[problem]}
            </p>
          )}
          <button type="submit" className={canPaste ? undefined : 'birding-button-primary'} disabled={busy !== null || !isChanged || !draft.trim()}>
            {busy === 'checking' ? 'Checking with eBird…' : 'Save key'}
          </button>
        </li>
      </ol>
    </form>
  );
}

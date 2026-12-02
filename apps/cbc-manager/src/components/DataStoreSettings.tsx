import { useState } from 'react';
import type { CbcDb } from '../db/cbcDb';
import { openCbcDb } from '../db/openCbcDb';
import {
  BROWSER_STORE,
  DEFAULT_SERVER_ADDRESS,
  describeDataStore,
  isSameDataStore,
  saveDataStore,
  type DataStore,
} from '../services/dataStore';
import { clearHandle } from '../services/autoSave';
import { describeError } from '../services/describeError';
import type { ConfirmDialogConfig } from './ConfirmDialog';

interface Props {
  /** The store the app opened on this page load. */
  current: DataStore;
  /** The database opened from `current`. */
  currentDb: CbcDb;
  confirm: (config: ConfirmDialogConfig) => void;
}

/**
 * Turns Auto-Save off, closes both databases so their writes reach storage, saves the choice, and reloads.
 * Auto-Save goes off because its file holds the old store's data, and the first load after the
 * reload would write the new store's over it.
 */
async function switchTo(target: DataStore, targetDb: CbcDb, currentDb: CbcDb): Promise<void> {
  await clearHandle();
  await targetDb.close();
  // A store that never opened, such as a server that was down, has nothing to write.
  await currentDb.close().catch(() => undefined);
  saveDataStore(localStorage, target);
  // Every screen holds the old database; a fresh page load opens the new one everywhere at once.
  window.location.reload();
}

/** Closes a database the switch opened and will not use; one that never opened has nothing to close. */
function closeUnused(db: CbcDb): Promise<void> {
  return db.close().catch(() => undefined);
}

export function DataStoreSettings({ current, currentDb, confirm }: Props) {
  const [kind, setKind] = useState(current.kind);
  const [address, setAddress] = useState(current.kind === 'server' ? current.address : DEFAULT_SERVER_ADDRESS);
  const [token, setToken] = useState(current.kind === 'server' ? current.token : '');
  const [isCopyChecked, setIsCopyChecked] = useState(true);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const target: DataStore =
    kind === 'browser' ? BROWSER_STORE : { kind: 'server', address: address.trim(), token: token.trim() };
  const isChanged = !isSameDataStore(target, current);
  const isComplete = target.kind === 'browser' || (target.address !== '' && target.token !== '');
  const isCopyOffered = target.kind !== current.kind;

  async function readCurrentBackup(): Promise<string> {
    try {
      await currentDb.init();
      return await currentDb.exportJsonBackup();
    } catch (err) {
      throw new Error(
        `Could not read your circles from ${describeDataStore(current)}: ${describeError(err)} Clear "Copy my circles" to switch without them.`,
        { cause: err }
      );
    }
  }

  async function copyThenSwitch(backup: string): Promise<void> {
    const targetDb = openCbcDb(target);
    try {
      await targetDb.init();
      await targetDb.importJsonBackup(backup);
      await switchTo(target, targetDb, currentDb);
    } catch (err) {
      setError(describeError(err));
      await closeUnused(targetDb);
    }
  }

  async function apply() {
    setIsBusy(true);
    setError(null);
    const targetDb = openCbcDb(target);
    try {
      await targetDb.init();
      if (!isCopyOffered || !isCopyChecked) {
        await switchTo(target, targetDb, currentDb);
        return;
      }
      const backup = await readCurrentBackup();
      const existing = await targetDb.getSavedCircles();
      // Closed while the user decides, so Cancel leaves no second database open in the tab.
      await targetDb.close();
      if (existing.length === 0) {
        await copyThenSwitch(backup);
        return;
      }
      confirm({
        title: 'Replace circles with the same code?',
        message: `${describeDataStore(target)} already has ${existing.length} circle${existing.length === 1 ? '' : 's'}. Each circle you copy replaces the one there with the same code, with its roster, areas, and parties. Circles only there stay.`,
        details: existing.map((c) => `${c.code}: ${c.name}`),
        confirmLabel: 'Copy and switch',
        onConfirm: () => copyThenSwitch(backup),
      });
    } catch (err) {
      setError(describeError(err));
      await closeUnused(targetDb);
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <div className="data-store-form">
      <fieldset disabled={isBusy} aria-label="Where your data lives">
        <label>
          <input type="radio" name="data-store" checked={kind === 'browser'} onChange={() => setKind('browser')} /> In
          this browser (the default)
        </label>
        <label>
          <input type="radio" name="data-store" checked={kind === 'server'} onChange={() => setKind('server')} /> Local
          database server on this computer
        </label>
        {kind === 'server' && (
          <div className="ebird-bar">
            <input
              type="text"
              inputMode="url"
              spellCheck={false}
              aria-label="Local database server address"
              placeholder={DEFAULT_SERVER_ADDRESS}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
            <input
              type="password"
              aria-label="Local database server token"
              placeholder="Token the server printed"
              autoComplete="off"
              value={token}
              onChange={(e) => setToken(e.target.value)}
            />
          </div>
        )}
        {isChanged && isCopyOffered && (
          <label>
            <input type="checkbox" checked={isCopyChecked} onChange={(e) => setIsCopyChecked(e.target.checked)} /> Copy my
            circles from {describeDataStore(current)}
          </label>
        )}
        <div className="ebird-bar">
          <button
            type="button"
            className="btn-primary"
            disabled={!isChanged || !isComplete}
            onClick={() => void apply()}
          >
            {isBusy ? 'Checking...' : 'Switch'}
          </button>
          <span className="muted">Now using {describeDataStore(current)}.</span>
        </div>
      </fieldset>
      {error && (
        <p className="error-box" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

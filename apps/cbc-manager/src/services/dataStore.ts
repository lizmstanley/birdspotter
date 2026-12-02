/** Where the circle manager keeps its data: PGlite in this browser, or the local database server. */
export type DataStore =
  | { readonly kind: 'browser' }
  | { readonly kind: 'server'; readonly address: string; readonly token: string };

export const DATA_STORE_KEY = 'cbc_manager_data_store';
export const DEFAULT_SERVER_ADDRESS = 'http://127.0.0.1:5480';
export const BROWSER_STORE: DataStore = { kind: 'browser' };

type KeyValueStore = Pick<Storage, 'getItem' | 'setItem'>;

/** @returns the saved choice, or in-browser storage when none is saved or it can't be read */
export function loadDataStore(storage: KeyValueStore): DataStore {
  try {
    const saved: unknown = JSON.parse(storage.getItem(DATA_STORE_KEY) ?? 'null');
    if (saved && typeof saved === 'object') {
      const { kind, address, token } = saved as Record<string, unknown>;
      if (kind === 'server' && typeof address === 'string' && typeof token === 'string') {
        return { kind, address, token };
      }
    }
  } catch {
    // A value this code did not write falls back to the default, as no value does.
  }
  return BROWSER_STORE;
}

export function saveDataStore(storage: KeyValueStore, store: DataStore): void {
  storage.setItem(DATA_STORE_KEY, JSON.stringify(store));
}

export function isSameDataStore(a: DataStore, b: DataStore): boolean {
  if (a.kind === 'browser' || b.kind === 'browser') return a.kind === b.kind;
  return a.address === b.address && a.token === b.token;
}

export function describeDataStore(store: DataStore): string {
  return store.kind === 'browser' ? 'this browser' : `the local database server at ${store.address}`;
}

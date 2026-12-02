import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BROWSER_STORE, DATA_STORE_KEY, isSameDataStore, loadDataStore, saveDataStore } from './dataStore.ts';

function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  };
}

test('with nothing saved, data stays in the browser', () => {
  assert.deepEqual(loadDataStore(memoryStorage()), BROWSER_STORE);
});

test('a saved server choice comes back with its address and token', () => {
  const storage = memoryStorage();
  const server = { kind: 'server', address: 'http://127.0.0.1:5480', token: 'abc' } as const;
  saveDataStore(storage, server);
  assert.deepEqual(loadDataStore(storage), server);
});

test('a saved value that is not a whole choice falls back to the browser', () => {
  for (const saved of ['not json', '{"kind":"server","address":"http://127.0.0.1:5480"}', '"server"', '{"kind":"cloud"}']) {
    assert.deepEqual(loadDataStore(memoryStorage({ [DATA_STORE_KEY]: saved })), BROWSER_STORE, saved);
  }
});

test('two server choices are the same only with the same address and token', () => {
  const server = { kind: 'server', address: 'http://127.0.0.1:5480', token: 'abc' } as const;
  assert.equal(isSameDataStore(server, { ...server }), true);
  assert.equal(isSameDataStore(server, { ...server, token: 'new' }), false);
  assert.equal(isSameDataStore(server, BROWSER_STORE), false);
  assert.equal(isSameDataStore(BROWSER_STORE, { kind: 'browser' }), true);
});

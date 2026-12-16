import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { KeyValueStorage } from '@birdspotter/birding-core/storage.ts';
import { FIRST_RUN_DONE_STORAGE_KEY } from './appIdentity.ts';
import { isFirstRunDone, markFirstRunDone } from './firstRun.ts';

function memoryStorage(): KeyValueStorage {
  const items = new Map<string, string>();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      items.set(key, value);
    },
    removeItem: (key) => {
      items.delete(key);
    },
  };
}

const blockedStorage: KeyValueStorage = {
  getItem: () => {
    throw new Error('blocked');
  },
  setItem: () => {
    throw new Error('blocked');
  },
  removeItem: () => {
    throw new Error('blocked');
  },
};

test('the first screen shows until the person leaves it, then stays gone', () => {
  const storage = memoryStorage();
  assert.equal(isFirstRunDone(storage), false);
  markFirstRunDone(storage);
  assert.equal(isFirstRunDone(storage), true);
});

test('a stored value other than done keeps the first screen', () => {
  const storage = memoryStorage();
  storage.setItem(FIRST_RUN_DONE_STORAGE_KEY, 'true');
  assert.equal(isFirstRunDone(storage), false);
});

test('blocked or missing storage shows the first screen and never throws', () => {
  assert.equal(isFirstRunDone(null), false);
  assert.equal(isFirstRunDone(blockedStorage), false);
  markFirstRunDone(null);
  markFirstRunDone(blockedStorage);
});

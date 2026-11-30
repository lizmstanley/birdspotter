import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startCreditsFolded } from './mapCredits.ts';

type Handler = () => void;
type CreditsMap = Parameters<typeof startCreditsFolded>[0];

function fakeMap() {
  const handlers: Record<string, Handler[]> = {};
  const classes = new Set(['maplibregl-ctrl', 'maplibregl-ctrl-attrib']);
  const credits = {
    classList: { contains: (name: string) => classes.has(name), remove: (name: string) => classes.delete(name) },
  };
  const map = {
    on: (event: string, handler: Handler) => (handlers[event] ??= []).push(handler),
    off: (event: string, handler: Handler) => {
      handlers[event] = (handlers[event] ?? []).filter((each) => each !== handler);
    },
    getContainer: () => ({
      querySelector: (selector: string) => (selector === '.maplibregl-ctrl-attrib' ? credits : null),
    }),
  };
  return {
    map: map as unknown as CreditsMap,
    emit: (event: string) => [...(handlers[event] ?? [])].forEach((handler) => handler()),
    openCredits: () => classes.add('maplibregl-compact').add('maplibregl-compact-show'),
    isOpen: () => classes.has('maplibregl-compact-show'),
  };
}

test('credits MapLibre opened when the control was added are folded to the (i) button', () => {
  const fake = fakeMap();
  fake.openCredits();
  startCreditsFolded(fake.map);
  assert.equal(fake.isOpen(), false);
  fake.openCredits();
  fake.emit('sourcedata');
  assert.equal(fake.isOpen(), true);
});

test('credits MapLibre opens when the source data arrives are folded to the (i) button', () => {
  const fake = fakeMap();
  startCreditsFolded(fake.map);
  fake.emit('sourcedata');
  fake.openCredits();
  fake.emit('sourcedata');
  assert.equal(fake.isOpen(), false);
});

test('credits MapLibre opens with the style are folded to the (i) button', () => {
  const fake = fakeMap();
  startCreditsFolded(fake.map);
  fake.openCredits();
  fake.emit('styledata');
  assert.equal(fake.isOpen(), false);
});

test('credits the person opens with (i) stay open as more map data arrives', () => {
  const fake = fakeMap();
  startCreditsFolded(fake.map);
  fake.openCredits();
  fake.emit('sourcedata');
  fake.openCredits();
  fake.emit('sourcedata');
  fake.emit('styledata');
  assert.equal(fake.isOpen(), true);
});

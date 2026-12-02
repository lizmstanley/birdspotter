import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Gate, GateTimeoutError } from './gate.ts';

test('waiters get the gate in the order they asked', async () => {
  const gate = new Gate();
  const order: string[] = [];
  await gate.acquire();
  const first = gate.acquire().then(() => order.push('first'));
  const second = gate.acquire().then(() => order.push('second'));

  gate.release();
  await first;
  gate.release();
  await second;

  assert.deepEqual(order, ['first', 'second']);
});

test('a waiter that times out leaves the line, and the next one gets the gate', async () => {
  const gate = new Gate();
  await gate.acquire();
  const impatient = gate.acquire(10);
  const patient = gate.acquire();

  await assert.rejects(impatient, GateTimeoutError);
  gate.release();
  await patient;
  gate.release();

  await gate.acquire(10);
});

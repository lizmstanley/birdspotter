import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toWireJson } from './wire.ts';

test('a Date anywhere in the value goes out tagged with its epoch milliseconds', () => {
  const at = new Date('2026-12-14T07:30:00.123Z');
  const json = toWireJson({ rows: [{ count_date: at, list: [at], nested: { at } }] });

  const tagged = { $date: at.getTime() };
  assert.deepEqual(JSON.parse(json), { rows: [{ count_date: tagged, list: [tagged], nested: { at: tagged } }] });
});

test('a bigint goes out tagged with its digits, so none are lost', () => {
  assert.equal(toWireJson({ n: 9007199254740993n }), '{"n":{"$bigint":"9007199254740993"}}');
});

test('values other than Date and bigint keep their JSON form', () => {
  const value = { n: '1.50', big: 9007199254740991, list: ['a', 'b'], json: { a: [1, null] }, none: null };
  assert.equal(toWireJson(value), JSON.stringify(value));
});

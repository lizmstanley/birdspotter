import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  EFFORT_FORM_URL_MAX_LENGTH,
  EFFORT_PLACEHOLDERS,
  fillEffortForm,
  isEffortFormUrl,
  unknownPlaceholders,
  type EffortValues,
} from './effortShare.ts';

const VALUES: EffortValues = {
  area: '12',
  date: '2026-12-19',
  start: '07:00',
  end: '16:30',
  hours: '9.50',
  miles: '45.06',
  participants: '3',
  foot_hours: '4.13',
  foot_miles: '3.20',
  car_hours: '5.38',
  car_miles: '41.86',
};

test('only an https address with no spaces, up to the limit, is a form address', () => {
  const https = 'https://example.test/f?x=1';
  assert.equal(isEffortFormUrl(https), true);
  assert.equal(isEffortFormUrl(`https://example.test/?q=${'a'.repeat(EFFORT_FORM_URL_MAX_LENGTH)}`), false);
  for (const url of ['http://example.test/f', 'javascript:alert(1)', 'data:text/html,hi', 'mailto:x@example.test', ` ${https}`, 'https://example.test/a b', 'HTTPS://example.test/f', '']) {
    assert.equal(isEffortFormUrl(url), false, url);
  }
});

test('fills every placeholder, braced or percent-encoded, in any case', () => {
  const url = 'https://example.test/f?a={area}&d=%7Bdate%7D&s={START}&e=%7bend%7d&h={hours}';
  assert.equal(fillEffortForm(url, VALUES), 'https://example.test/f?a=12&d=2026-12-19&s=07%3A00&e=16%3A30&h=9.50');
});

test('encodes each value, so a value cannot add a field or end the address', () => {
  const url = 'https://example.test/f?a={area}&p={participants}';
  const filled = fillEffortForm(url, { ...VALUES, area: '12&x=1#y /z' });
  assert.equal(filled, 'https://example.test/f?a=12%26x%3D1%23y%20%2Fz&p=3');
  assert.equal(new URL(filled).searchParams.get('a'), '12&x=1#y /z');
});

test('fills every listed placeholder', () => {
  const url = `https://example.test/f?${EFFORT_PLACEHOLDERS.map((name) => `${name}={${name}}`).join('&')}`;
  const params = new URL(fillEffortForm(url, VALUES)).searchParams;
  assert.deepEqual(Object.fromEntries(params), VALUES);
});

test('leaves an unknown token as typed, and an address with no placeholders unchanged', () => {
  assert.equal(fillEffortForm('https://example.test/f?x={feeder_hours}', VALUES), 'https://example.test/f?x={feeder_hours}');
  assert.equal(fillEffortForm('https://forms.example.test/abc', VALUES), 'https://forms.example.test/abc');
});

test('names each unknown token once, braced or percent-encoded', () => {
  const url = 'https://example.test/f?a={area}&b={feeder_hours}&c=%7Bfeeder_hours%7D&d=%7Bkm%7D';
  assert.deepEqual(unknownPlaceholders(url), ['feeder_hours', 'km']);
  assert.deepEqual(unknownPlaceholders('https://example.test/f?a={area}&h={HOURS}'), []);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installedAppIntentUrl, launchInstalledApp } from './launchInstalledApp.ts';

const PAGE = 'https://example.test/app/';

function fallbackOf(intentUrl: string): string {
  const encoded = /;S\.browser_fallback_url=([^;]+);end$/.exec(intentUrl)?.[1];
  assert.ok(encoded, `no fallback address in ${intentUrl}`);
  return decodeURIComponent(encoded);
}

test('falls back to the open page with an empty fragment, so a failed launch does not load the page again', () => {
  assert.equal(fallbackOf(installedAppIntentUrl(PAGE)), `${PAGE}#`);
  assert.equal(fallbackOf(installedAppIntentUrl(`${PAGE}?from=a;b#old`)), `${PAGE}?from=a;b#`);
});

test('names a scheme of its own, not https, which Chrome would answer itself', () => {
  assert.match(installedAppIntentUrl(PAGE), /^intent:\/\/open#Intent;scheme=birding-open-installed;/);
});

function fakeWindow(href: string) {
  const location = {
    href,
    pathname: new URL(href).pathname,
    search: new URL(href).search,
    assigned: [] as string[],
    assign(url: string) {
      this.assigned.push(url);
    },
  };
  const history = {
    state: null,
    replaceState: (_state: unknown, _title: string, next: string) => {
      location.href = new URL(next, location.href).href;
    },
  };
  return { win: { location, history } as unknown as Window, location };
}

test('a tap after a failed launch first drops the empty fragment, so the page is not reloaded', () => {
  const { win, location } = fakeWindow(`${PAGE}?from=mail#`);
  launchInstalledApp(win);
  assert.equal(location.href, `${PAGE}?from=mail`);
  assert.deepEqual(location.assigned.map(fallbackOf), [`${PAGE}?from=mail#`]);
});

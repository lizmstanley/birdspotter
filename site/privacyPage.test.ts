import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const REPO = join(import.meta.dirname, '..');
const PHONE_APPS = ['apps/birdspotter', 'apps/cbc-scout'];
const SHARED_SOURCE = ['packages/birding-core/src'];
const SCANNED_EXTENSIONS = ['.ts', '.tsx', '.js', '.html', '.webmanifest'];
// Core files no phone app imports, so their hosts never hear from a phone.
const NOT_IN_PHONE_APPS = ['audubonCircles', 'audubonCirclePage'];
const SKIPPED_FILES = new Set(NOT_IN_PHONE_APPS.map((name) => join(REPO, SHARED_SOURCE[0], `${name}.ts`)));

function isScannedFile(name: string): boolean {
  if (SKIPPED_FILES.has(name)) return false;
  return SCANNED_EXTENSIONS.some((extension) => name.endsWith(extension)) && !name.endsWith('.test.ts');
}

function runtimeFiles(path: string): string[] {
  if (!statSync(path).isDirectory()) return isScannedFile(path) ? [path] : [];
  return readdirSync(path)
    .filter((name) => name !== 'node_modules' && name !== 'testing')
    .flatMap((name) => runtimeFiles(join(path, name)));
}

// CBC Scout bundles the circle manager files that package's exports map lists.
function circleManagerSharedFiles(): string[] {
  const manifest = JSON.parse(readFileSync(join(REPO, 'apps/cbc-manager/package.json'), 'utf8')) as {
    exports: Record<string, string>;
  };
  return Object.values(manifest.exports).map((path) => join(REPO, 'apps/cbc-manager', path));
}

function hostsNamedIn(text: string): Set<string> {
  return new Set([...text.matchAll(/https?:\/\/([a-z0-9.-]+)/gi)].map(([, host]) => host.toLowerCase()));
}

function phoneAppFiles(): string[] {
  return [
    ...[...PHONE_APPS, ...SHARED_SOURCE].flatMap((folder) => runtimeFiles(join(REPO, folder))),
    ...circleManagerSharedFiles(),
  ];
}

function phoneAppHosts(): Set<string> {
  return new Set(phoneAppFiles().flatMap((file) => [...hostsNamedIn(readFileSync(file, 'utf8'))]));
}

test('no phone app code imports a core file the host scan skips', () => {
  const importers = phoneAppFiles().filter((file) => {
    const text = readFileSync(file, 'utf8');
    return NOT_IN_PHONE_APPS.some((name) => new RegExp(`/${name}(\\.ts)?['"\`]`).test(text));
  });
  assert.deepEqual(importers, [], 'take the file off NOT_IN_PHONE_APPS and name its hosts on the privacy page');
});

test("the privacy page names every outside host in the phone apps' code", () => {
  const page = readFileSync(join(REPO, 'site/privacy/index.html'), 'utf8');
  const hosts = phoneAppHosts();

  assert.ok(hosts.has('api.ebird.org'), 'the scan found no eBird API address, so it read no app code');
  const unnamed = [...hosts].filter((host) => !page.includes(`<code>${host}</code>`));
  assert.deepEqual(unnamed, [], 'add each host to site/privacy/index.html, saying what it receives and when');
});

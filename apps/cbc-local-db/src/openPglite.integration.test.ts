import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { openAsBlob } from 'node:fs';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { installedPgliteFilePaths, openPglite, type PgliteFiles } from './openPglite.ts';

const tempDirs: string[] = [];
after(() => Promise.all(tempDirs.map((dir) => rm(dir, { recursive: true, force: true }))));

async function installedFiles(): Promise<PgliteFiles> {
  const paths = await installedPgliteFilePaths();
  const [pgliteWasm, initdbWasm, fsBundle, citextBundle] = await Promise.all([
    openAsBlob(paths.pgliteWasm),
    openAsBlob(paths.initdbWasm),
    openAsBlob(paths.fsBundle),
    openAsBlob(paths.citextBundle),
  ]);
  return { pgliteWasm, initdbWasm, fsBundle, citextBundle };
}

async function copiesOfCitext(): Promise<string[]> {
  return (await readdir(tmpdir())).filter((name) => name.startsWith('cbc-local-db-citext-'));
}

test('handed files, PGlite opens a data folder with citext, keeps rows across a reopen, and leaves no copy behind', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'cbc-local-db-test-'));
  tempDirs.push(dataDir);
  const files = await installedFiles();
  const copiesBefore = await copiesOfCitext();

  const first = await openPglite(dataDir, files);
  await first.exec("CREATE EXTENSION citext; CREATE TABLE birds (name citext); INSERT INTO birds VALUES ('Snowy Owl');");
  await first.close();
  const second = await openPglite(dataDir, files);
  const { rows } = await second.query<{ name: string }>("SELECT name FROM birds WHERE name = 'SNOWY OWL'");
  await second.close();

  assert.deepEqual(rows, [{ name: 'Snowy Owl' }]);
  assert.deepEqual(await copiesOfCitext(), copiesBefore);
});

test('handed files, PGlite runs the wasm it was handed, not the installed one', async () => {
  const files = await installedFiles();
  const broken: PgliteFiles = { ...files, pgliteWasm: new Blob([new Uint8Array([0, 1, 2, 3])]) };

  await assert.rejects(openPglite(undefined, broken), WebAssembly.CompileError);
});

test('handed files, PGlite loads citext from the bundle it was handed, not the installed one', async () => {
  const files = await installedFiles();
  // Another extension's bundle, from the same PGlite: it unpacks fine but holds no citext.
  const { citextBundle } = await installedPgliteFilePaths();
  const hstoreBundle = await openAsBlob(join(dirname(citextBundle), 'hstore.tar.gz'));
  const db = await openPglite(undefined, { ...files, citextBundle: hstoreBundle });
  try {
    await assert.rejects(db.exec('CREATE EXTENSION citext'), /extension "citext" is not available/);
  } finally {
    await db.close();
  }
});

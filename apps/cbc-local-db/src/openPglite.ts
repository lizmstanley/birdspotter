import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PGlite, type Extension } from '@electric-sql/pglite';
import { citext } from '@electric-sql/pglite/contrib/citext';

/** PGlite's own files. PGlite loads them from beside its code unless it is handed them. */
export interface PgliteFiles {
  readonly pgliteWasm: Blob;
  readonly initdbWasm: Blob;
  readonly fsBundle: Blob;
  readonly citextBundle: Blob;
}

/** Each file's name in the installed PGlite, kept as is inside a compiled binary. */
export const PGLITE_FILE_NAMES = {
  pgliteWasm: 'pglite.wasm',
  initdbWasm: 'initdb.wasm',
  fsBundle: 'pglite.data',
  citextBundle: 'citext.tar.gz',
} as const satisfies Record<keyof PgliteFiles, string>;

/** Where the installed PGlite keeps each of its files. */
export async function installedPgliteFilePaths(): Promise<Record<keyof PgliteFiles, string>> {
  // citext's setup only names its bundle file; it reads neither argument.
  const { bundlePath } = await citext.setup(undefined as never, {});
  if (!bundlePath) throw new Error('openPglite: the installed citext names no bundle file.');
  return {
    pgliteWasm: fileURLToPath(import.meta.resolve('@electric-sql/pglite/pglite.wasm')),
    initdbWasm: fileURLToPath(import.meta.resolve('@electric-sql/pglite/initdb.wasm')),
    fsBundle: fileURLToPath(import.meta.resolve('@electric-sql/pglite/pglite.data')),
    citextBundle: fileURLToPath(bundlePath),
  };
}

async function compileWasm(file: Blob): Promise<WebAssembly.Module> {
  return WebAssembly.compile(await file.arrayBuffer());
}

/**
 * Opens PGlite with `citext`, in `dataDir`, or in memory when it is undefined.
 * @param files PGlite's files, for a build that carries them inside; omit to load them from node_modules
 * @param loadDataDir a data folder saved by PGlite's `dumpDataDir`, to start from; omit for an empty database
 */
export async function openPglite(
  dataDir: string | undefined,
  files?: PgliteFiles,
  loadDataDir?: Blob
): Promise<PGlite> {
  if (!files) return PGlite.create(dataDir, { extensions: { citext }, loadDataDir });

  const [pgliteWasmModule, initdbWasmModule] = await Promise.all([
    compileWasm(files.pgliteWasm),
    compileWasm(files.initdbWasm),
  ]);
  // PGlite streams an extension bundle from a real file, which a file inside a Bun binary is not.
  // It unpacks the bundle while it starts, so the copy goes once PGlite is up.
  const copyDir = await mkdtemp(join(tmpdir(), 'cbc-local-db-citext-'));
  try {
    const bundle = join(copyDir, PGLITE_FILE_NAMES.citextBundle);
    await writeFile(bundle, new Uint8Array(await files.citextBundle.arrayBuffer()));
    const copiedCitext: Extension = {
      name: citext.name,
      setup: async () => ({ bundlePath: pathToFileURL(bundle) }),
    };
    return await PGlite.create(dataDir, {
      pgliteWasmModule,
      initdbWasmModule,
      fsBundle: files.fsBundle,
      loadDataDir,
      extensions: { citext: copiedCitext },
    });
  } finally {
    await rm(copyDir, { recursive: true, force: true });
  }
}

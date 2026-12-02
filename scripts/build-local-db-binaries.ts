// Compiles the local database server into one program per OS with Bun, PGlite's files inside.
// Usage: node scripts/build-local-db-binaries.ts [<download name> ...]   (default: every download)
// Needs `bun` on PATH. Writes to apps/cbc-local-db/binaries/.
import { execFileSync } from 'node:child_process';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { installedPgliteFilePaths, PGLITE_FILE_NAMES } from '../apps/cbc-local-db/src/openPglite.ts';

// x64 builds use Bun's baseline target, which runs on CPUs without AVX2.
const LOCAL_DB_DOWNLOADS = [
  { fileName: 'cbc-local-db-linux-x64', bunTarget: 'bun-linux-x64-baseline' },
  { fileName: 'cbc-local-db-linux-arm64', bunTarget: 'bun-linux-arm64' },
  { fileName: 'cbc-local-db-macos-arm64', bunTarget: 'bun-darwin-arm64' },
  { fileName: 'cbc-local-db-macos-x64', bunTarget: 'bun-darwin-x64-baseline' },
  { fileName: 'cbc-local-db-windows-x64.exe', bunTarget: 'bun-windows-x64-baseline' },
] as const;

const serverDir = fileURLToPath(new URL('../apps/cbc-local-db/', import.meta.url));
const outDir = join(serverDir, 'binaries');

const wanted = process.argv.slice(2);
const unknown = wanted.filter((name) => !LOCAL_DB_DOWNLOADS.some((download) => download.fileName === name));
if (unknown.length > 0) {
  console.error(`No such download: ${unknown.join(', ')}. Known: ${LOCAL_DB_DOWNLOADS.map((d) => d.fileName).join(', ')}`);
  process.exit(1);
}
const downloads = wanted.length === 0 ? LOCAL_DB_DOWNLOADS : LOCAL_DB_DOWNLOADS.filter((d) => wanted.includes(d.fileName));

const paths = await installedPgliteFilePaths();
// The binary finds each file by name, so a renamed file in a new PGlite fails here, not at a user's start.
for (const key of Object.keys(PGLITE_FILE_NAMES) as (keyof typeof PGLITE_FILE_NAMES)[]) {
  if (basename(paths[key]) !== PGLITE_FILE_NAMES[key]) {
    throw new Error(`build-local-db-binaries: PGlite's ${key} is ${basename(paths[key])}, not ${PGLITE_FILE_NAMES[key]}.`);
  }
}

for (const download of downloads) {
  execFileSync(
    'bun',
    [
      'build',
      '--compile',
      `--target=${download.bunTarget}`,
      // Keeps each embedded file's own name, so the binary can find it.
      '--asset-naming=[name].[ext]',
      // pglite.wasm and pglite.data would otherwise both claim the entry name pglite.js.
      '--entry-naming=[name]-[hash].[ext]',
      join(serverDir, 'src/binary.ts'),
      ...Object.values(paths),
      '--outfile',
      join(outDir, download.fileName),
    ],
    { stdio: 'inherit' }
  );
}

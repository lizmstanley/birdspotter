import { runServerCommand } from './command.ts';
import { PGLITE_FILE_NAMES, type PgliteFiles } from './openPglite.ts';

/** The files `bun build --compile` put inside the binary, each named as it was on disk. */
declare const Bun: { readonly embeddedFiles: ReadonlyArray<Blob & { readonly name: string }> };

class MissingEmbeddedFileError extends Error {
  readonly fileName: string;

  constructor(fileName: string) {
    super('cbc-local-db: this download is missing a file it needs. Download it again.');
    this.fileName = fileName;
    this.name = 'MissingEmbeddedFileError';
  }
}

function embedded(fileName: string): Blob {
  const file = Bun.embeddedFiles.find((candidate) => candidate.name === fileName);
  if (!file) throw new MissingEmbeddedFileError(fileName);
  return file;
}

const pgliteFiles: PgliteFiles = {
  pgliteWasm: embedded(PGLITE_FILE_NAMES.pgliteWasm),
  initdbWasm: embedded(PGLITE_FILE_NAMES.initdbWasm),
  fsBundle: embedded(PGLITE_FILE_NAMES.fsBundle),
  citextBundle: embedded(PGLITE_FILE_NAMES.citextBundle),
};
runServerCommand(pgliteFiles);

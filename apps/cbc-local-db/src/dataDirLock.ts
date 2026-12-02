import { link, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const LOCK_FILE = 'server.pid';

export class DataDirInUseError extends Error {
  readonly dataDir: string;
  /** The process holding the folder, or null when its lock file names none yet. */
  readonly pid: number | null;

  constructor(dataDir: string, pid: number | null) {
    super(
      `Another CBC local database server${pid === null ? '' : ` (process ${pid})`} already uses ${dataDir}. Stop it first. If no server is running, delete ${join(dataDir, LOCK_FILE)}.`
    );
    this.dataDir = dataDir;
    this.pid = pid;
    this.name = 'DataDirInUseError';
  }
}

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    // EPERM: the process exists but belongs to another user.
    return (err as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** Puts the lock file in place, whole, only if none is there: a link appears with its pid already written. */
async function claim(lockPath: string, pidPath: string): Promise<boolean> {
  try {
    await link(pidPath, lockPath);
    return true;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'EEXIST') return false;
    throw err;
  }
}

/** @returns the pid the lock names, or null when it names none */
async function lockHolder(lockPath: string): Promise<number | null> {
  const pid = Number((await readFile(lockPath, 'utf8').catch(() => '')).trim());
  return Number.isInteger(pid) && pid > 0 ? pid : null;
}

/**
 * Moves aside the lock of `deadPid`, then removes it. When the file moved is no longer that lock,
 * another server took the folder over first: its lock goes back and this server stops.
 * @throws DataDirInUseError when another server claimed the folder first
 */
async function takeOverStaleLock(dataDir: string, lockPath: string, deadPid: number): Promise<void> {
  const asidePath = `${lockPath}.stale.${process.pid}`;
  try {
    await rename(lockPath, asidePath);
  } catch (err) {
    // Gone already: another server moved it, and the claim that follows settles which one wins.
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw err;
  }
  const moved = await lockHolder(asidePath);
  if (moved !== deadPid) {
    await link(asidePath, lockPath).catch(() => undefined);
    await rm(asidePath, { force: true });
    throw new DataDirInUseError(dataDir, moved);
  }
  await rm(asidePath, { force: true });
}

/**
 * Claims `dataDir` for this process, since PGlite lets a second server open the same folder.
 * A lock left by a process that has exited is taken over.
 * @returns a function that gives the folder up
 * @throws DataDirInUseError when another process holds the folder
 */
export async function lockDataDir(dataDir: string): Promise<() => Promise<void>> {
  const lockPath = join(dataDir, LOCK_FILE);
  const pidPath = join(dataDir, `${LOCK_FILE}.${process.pid}`);
  await writeFile(pidPath, String(process.pid));
  try {
    if (!(await claim(lockPath, pidPath))) {
      const holder = await lockHolder(lockPath);
      if (holder === null || isRunning(holder)) throw new DataDirInUseError(dataDir, holder);
      await takeOverStaleLock(dataDir, lockPath, holder);
      if (!(await claim(lockPath, pidPath))) throw new DataDirInUseError(dataDir, await lockHolder(lockPath));
    }
  } finally {
    await rm(pidPath, { force: true });
  }
  return () => rm(lockPath, { force: true });
}

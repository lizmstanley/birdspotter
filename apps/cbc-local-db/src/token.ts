import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const TOKEN_FILE = 'token';

export function newToken(): string {
  return randomBytes(32).toString('base64url');
}

/** Reads the token saved in `dataDir`, or makes one and saves it readable by this user only. */
export async function loadOrCreateToken(dataDir: string): Promise<string> {
  const path = join(dataDir, TOKEN_FILE);
  try {
    const saved = (await readFile(path, 'utf8')).trim();
    if (saved) return saved;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
  }
  const token = newToken();
  await writeFile(path, `${token}\n`, { mode: 0o600 });
  return token;
}

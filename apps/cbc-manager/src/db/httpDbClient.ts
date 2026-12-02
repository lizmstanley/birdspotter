import {
  LocalServerBusyError,
  LocalServerNotRecognizedError,
  LocalServerReplyError,
  LocalServerTokenError,
  LocalServerTooOldError,
  LocalServerUnreachableError,
} from './errors.ts';
import type { DbClient, Queryable, QueryResult } from './queryable.ts';

/** The lowest server API version this app works with. The server reports its own on /health. */
export const MIN_SERVER_API_VERSION = 1;

// The server's wire.ts writes these tags for values JSON can't hold; change both together.
const DATE_TAG = '$date';
const BIGINT_TAG = '$bigint';

/** Rebuilds the Date and bigint values PGlite returns in the browser. */
function reviveTagged(_key: string, value: unknown): unknown {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return value;
  const fields = Object.keys(value);
  if (fields.length !== 1) return value;
  const tagged = (value as Record<string, unknown>)[fields[0]];
  if (fields[0] === DATE_TAG) return new Date(typeof tagged === 'number' ? tagged : Number.NaN);
  if (fields[0] === BIGINT_TAG && typeof tagged === 'string') return BigInt(tagged);
  return value;
}

interface ErrorReply {
  error?: { kind?: unknown; message?: unknown; code?: unknown };
}

function replyError(address: string, status: number, reply: ErrorReply | null): Error {
  const error = reply?.error;
  if (!error || typeof error.kind !== 'string') return new LocalServerNotRecognizedError(address, status);
  if (error.kind === 'token') return new LocalServerTokenError();
  if (error.kind === 'busy') return new LocalServerBusyError();
  return new LocalServerReplyError(
    status,
    error.kind,
    String(error.message ?? 'the server refused the call.'),
    typeof error.code === 'string' ? error.code : null
  );
}

/** A DbClient over the CBC local database server (`apps/cbc-local-db`), so the data lives in a folder on this computer. */
export class HttpDbClient implements DbClient {
  private readonly address: string;
  private readonly token: string;

  /** @param address the server's address, such as `http://127.0.0.1:5480` */
  constructor(address: string, token: string) {
    this.address = address.replace(/\/+$/, '');
    this.token = token;
  }

  /**
   * @throws LocalServerUnreachableError, LocalServerNotRecognizedError, or LocalServerTokenError when the app can't use the server
   * @throws LocalServerTooOldError when the server's API version is below MIN_SERVER_API_VERSION
   */
  async checkServer(): Promise<void> {
    const { apiVersion } = await this.call<{ apiVersion: unknown }>('/health');
    if (typeof apiVersion !== 'number') throw new LocalServerNotRecognizedError(this.address, 200);
    if (apiVersion < MIN_SERVER_API_VERSION) throw new LocalServerTooOldError(apiVersion, MIN_SERVER_API_VERSION);
  }

  query<T>(sql: string, params: unknown[] = []): Promise<QueryResult<T>> {
    return this.call<QueryResult<T>>('/query', { sql, params });
  }

  exec(sql: string): Promise<unknown> {
    return this.call('/exec', { sql });
  }

  async transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T> {
    const { transaction } = await this.call<{ transaction: string }>('/begin', {});
    const tx: Queryable = {
      query: <R>(sql: string, params: unknown[] = []) => this.call<QueryResult<R>>('/query', { sql, params, transaction }),
      exec: (sql: string) => this.call('/exec', { sql, transaction }),
    };
    let result: T;
    try {
      result = await fn(tx);
    } catch (err) {
      // The caller needs fn's error, not the rollback's; a rollback that fails leaves the server to end it at its idle timeout.
      await this.call('/rollback', { transaction }).catch(() => undefined);
      throw err;
    }
    await this.call('/commit', { transaction });
    return result;
  }

  /** The server writes each statement to disk before it answers, so there is nothing to finish. */
  close(): Promise<void> {
    return Promise.resolve();
  }

  private async call<T>(path: string, body?: Record<string, unknown>): Promise<T> {
    let response: Response;
    try {
      response = await fetch(`${this.address}${path}`, {
        method: body ? 'POST' : 'GET',
        headers: {
          Authorization: `Bearer ${this.token}`,
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (err) {
      throw new LocalServerUnreachableError(this.address, err);
    }

    let reply: unknown;
    try {
      reply = JSON.parse(await response.text(), reviveTagged);
    } catch {
      throw new LocalServerNotRecognizedError(this.address, response.status);
    }
    if (!response.ok) throw replyError(this.address, response.status, reply as ErrorReply | null);
    return reply as T;
  }
}

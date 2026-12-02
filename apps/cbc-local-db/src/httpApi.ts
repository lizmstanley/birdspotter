import { createHash, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { GateTimeoutError } from './gate.ts';
import { TransactionClosedError, type SharedDatabase } from './sharedDatabase.ts';
import { toWireJson } from './wire.ts';

/**
 * Raised when a change breaks an older app. The app names the lowest version it accepts
 * in `httpDbClient.ts` (`MIN_SERVER_API_VERSION`).
 */
export const API_VERSION = 1;

export const APP_ORIGINS: readonly string[] = [
  // The hosted site (the app's HOSTED_SITE_URL), and GitHub Pages' own address for it.
  'https://lizstanley.com',
  'https://lizmstanley.github.io',
  // npm run dev and npm run preview
  'http://localhost:5173',
  'http://localhost:4173',
];

const MAX_BODY_BYTES = 10 * 1024 * 1024;

/** The `kind` of each error the app reads in an error reply. */
type ErrorKind = 'request' | 'origin' | 'token' | 'busy' | 'transaction_closed' | 'database' | 'server';

class RequestError extends Error {
  readonly status: number;
  readonly kind: ErrorKind;

  constructor(status: number, kind: ErrorKind, message: string) {
    super(message);
    this.status = status;
    this.kind = kind;
    this.name = 'RequestError';
  }
}

interface ApiOptions {
  readonly db: SharedDatabase;
  readonly token: string;
  readonly allowedOrigins: readonly string[];
}

type Body = Record<string, unknown>;
type Route = (body: Body) => Promise<unknown>;

function digest(text: string): Buffer {
  return createHash('sha256').update(text).digest();
}

function textField(body: Body, field: string): string {
  const value = body[field];
  if (typeof value !== 'string') throw new RequestError(400, 'request', `"${field}" must be text.`);
  return value;
}

function paramsField(body: Body): unknown[] {
  const value = body.params ?? [];
  if (!Array.isArray(value)) throw new RequestError(400, 'request', '"params" must be a list.');
  return value;
}

function optionalTransaction(body: Body): string | null {
  return body.transaction === undefined ? null : textField(body, 'transaction');
}

function routes(db: SharedDatabase): Record<string, Route> {
  return {
    'GET /health': async () => ({ apiVersion: API_VERSION }),
    'POST /query': async (body) => {
      const id = optionalTransaction(body);
      const sql = textField(body, 'sql');
      const params = paramsField(body);
      const result = id ? await db.queryIn(id, sql, params) : await db.query(sql, params);
      return { rows: result.rows };
    },
    'POST /exec': async (body) => {
      const id = optionalTransaction(body);
      const sql = textField(body, 'sql');
      await (id ? db.execIn(id, sql) : db.exec(sql));
      return {};
    },
    'POST /begin': async () => ({ transaction: await db.begin() }),
    'POST /commit': async (body) => {
      await db.commit(textField(body, 'transaction'));
      return {};
    },
    'POST /rollback': async (body) => {
      await db.rollback(textField(body, 'transaction'));
      return {};
    },
  };
}

async function readBody(req: IncomingMessage): Promise<Body> {
  if (req.method !== 'POST') return {};
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY_BYTES) throw new RequestError(413, 'request', 'The request is too large.');
    chunks.push(chunk as Buffer);
  }
  try {
    const body: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (body && typeof body === 'object' && !Array.isArray(body)) return body as Body;
  } catch {
    // Falls through to the same reply as a body that parses to something other than an object.
  }
  throw new RequestError(400, 'request', 'The request body must be a JSON object.');
}

/** Postgres error fields worth showing; PGlite puts them on its DatabaseError. */
function databaseFields(err: Error): Record<string, unknown> | null {
  const fields = err as Error & Record<string, unknown>;
  if (typeof fields.code !== 'string' || typeof fields.severity !== 'string') return null;
  return { code: fields.code, detail: fields.detail, hint: fields.hint, constraint: fields.constraint };
}

function errorReply(err: unknown): { status: number; body: unknown } {
  if (err instanceof RequestError) {
    return { status: err.status, body: { error: { kind: err.kind, message: err.message } } };
  }
  if (err instanceof GateTimeoutError) {
    return { status: 503, body: { error: { kind: 'busy', message: 'Another tool has the database open in a transaction.' } } };
  }
  if (err instanceof TransactionClosedError) {
    return { status: 410, body: { error: { kind: 'transaction_closed', message: err.message } } };
  }
  if (err instanceof Error) {
    const fields = databaseFields(err);
    if (fields) return { status: 400, body: { error: { kind: 'database', message: err.message, ...fields } } };
    return { status: 500, body: { error: { kind: 'server', message: err.message } } };
  }
  return { status: 500, body: { error: { kind: 'server', message: String(err) } } };
}

/** Builds the request handler: CORS for the app's origins, a token on every call, then the route. */
export function createApiHandler({ db, token, allowedOrigins }: ApiOptions) {
  const table = routes(db);
  const tokenDigest = digest(`Bearer ${token}`);

  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const origin = req.headers.origin;
    res.setHeader('Vary', 'Origin');
    // Serialized before the headers go, so a value JSON can't hold still gets an error reply.
    const send = (status: number, body: unknown) => {
      const text = toWireJson(body);
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(text);
    };

    if (origin !== undefined && !allowedOrigins.includes(origin)) {
      const reply = errorReply(new RequestError(403, 'origin', 'This page may not use the database.'));
      send(reply.status, reply.body);
      return;
    }
    if (origin) res.setHeader('Access-Control-Allow-Origin', origin);

    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.setHeader('Access-Control-Max-Age', '600');
      // Chrome asks before a public page reaches a local address; this header says the server agrees.
      if (req.headers['access-control-request-private-network'] === 'true') {
        res.setHeader('Access-Control-Allow-Private-Network', 'true');
      }
      res.writeHead(204).end();
      return;
    }

    try {
      const offered = digest(req.headers.authorization ?? '');
      if (!timingSafeEqual(offered, tokenDigest)) {
        throw new RequestError(401, 'token', 'The token does not match the one the server printed.');
      }
      const route = table[`${req.method} ${new URL(req.url ?? '/', 'http://localhost').pathname}`];
      if (!route) throw new RequestError(404, 'request', 'No such call.');
      send(200, await route(await readBody(req)));
    } catch (err) {
      const reply = errorReply(err);
      send(reply.status, reply.body);
    }
  };
}

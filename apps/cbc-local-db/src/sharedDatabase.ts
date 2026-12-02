import { randomUUID } from 'node:crypto';
import type { PGlite, Results, Transaction } from '@electric-sql/pglite';
import { Gate, GateTimeoutError } from './gate.ts';

export class TransactionClosedError extends Error {
  readonly transactionId: string;

  constructor(transactionId: string) {
    super('database: this transaction already ended, or sat idle and was rolled back.');
    this.transactionId = transactionId;
    this.name = 'TransactionClosedError';
  }
}

export class TransactionNotStartedError extends Error {
  constructor(cause: unknown) {
    super('database: could not start a transaction.', { cause });
    this.name = 'TransactionNotStartedError';
  }
}

export interface SharedDatabaseTimeouts {
  /** How long an app call waits while another tool holds the database. */
  readonly busyMilliseconds: number;
  /** How long an app transaction may sit with no call before it rolls back. */
  readonly idleTransactionMilliseconds: number;
}

/** The part of PGlite that pglite-socket's server calls. */
export type SocketDatabase = Pick<PGlite, 'waitReady' | 'runExclusive' | 'execProtocolRawStream' | 'isInTransaction' | 'exec'>;

interface OpenTransaction {
  readonly tx: Transaction;
  /** Commits when true, rolls back when false; settles when PGlite has done it. */
  readonly finish: (commit: boolean) => Promise<void>;
  idleTimer?: ReturnType<typeof setTimeout>;
}

const ROLLBACK = Symbol('rollback');

/**
 * One PGlite session shared by the app over HTTP and by psql or GUI tools over pglite-socket.
 * A gate keeps the two apart: an app transaction holds it from begin to commit or rollback,
 * and a socket transaction holds it from BEGIN to COMMIT or ROLLBACK.
 */
export class SharedDatabase {
  private readonly db: PGlite;
  private readonly timeouts: SharedDatabaseTimeouts;
  private readonly gate = new Gate();
  private readonly transactions = new Map<string, OpenTransaction>();
  /** True while a psql or GUI session holds the gate. */
  private socketHoldsGate = false;

  constructor(db: PGlite, timeouts: SharedDatabaseTimeouts) {
    this.db = db;
    this.timeouts = timeouts;
  }

  /** @throws GateTimeoutError when another tool holds the database past the busy timeout */
  async query(sql: string, params: unknown[]): Promise<Results> {
    await this.acquireForApp();
    try {
      return await this.db.query(sql, params);
    } finally {
      this.gate.release();
    }
  }

  /** @throws GateTimeoutError when another tool holds the database past the busy timeout */
  async exec(sql: string): Promise<void> {
    await this.acquireForApp();
    try {
      await this.db.exec(sql);
    } finally {
      this.gate.release();
    }
  }

  /**
   * Opens a transaction that stays open across calls until commit, rollback, or the idle timeout.
   * @returns the id later calls name
   * @throws GateTimeoutError when another tool holds the database past the busy timeout
   */
  async begin(): Promise<string> {
    await this.acquireForApp();
    let started!: (tx: Transaction) => void;
    const ready = new Promise<Transaction>((resolve) => (started = resolve));
    let decide!: (commit: boolean) => void;
    const decision = new Promise<boolean>((resolve) => (decide = resolve));

    const done = this.db
      .transaction(async (tx) => {
        started(tx);
        if (!(await decision)) throw ROLLBACK;
      })
      .catch((err: unknown) => {
        if (err !== ROLLBACK) throw err;
      })
      .finally(() => this.gate.release());

    let tx: Transaction;
    try {
      tx = await Promise.race([ready, done.then(() => Promise.reject(new Error('the transaction ended before it began')))]);
    } catch (err) {
      throw new TransactionNotStartedError(err);
    }

    const id = randomUUID();
    this.transactions.set(id, {
      tx,
      finish: (commit) => {
        decide(commit);
        return done;
      },
    });
    this.armIdleTimer(id);
    return id;
  }

  /** @throws TransactionClosedError when `id` names no open transaction */
  queryIn(id: string, sql: string, params: unknown[]): Promise<Results> {
    return this.runIn(id, (tx) => tx.query(sql, params));
  }

  /** @throws TransactionClosedError when `id` names no open transaction */
  async execIn(id: string, sql: string): Promise<void> {
    await this.runIn(id, (tx) => tx.exec(sql));
  }

  /**
   * @throws TransactionClosedError when `id` names no open transaction
   * @throws the database's error when COMMIT fails; the transaction is then rolled back
   */
  commit(id: string): Promise<void> {
    return this.end(id, true);
  }

  /** @throws TransactionClosedError when `id` names no open transaction */
  rollback(id: string): Promise<void> {
    return this.end(id, false);
  }

  /** Rolls back every open app transaction, for shutdown. */
  async rollbackAll(): Promise<void> {
    await Promise.allSettled([...this.transactions.keys()].map((id) => this.rollback(id)));
  }

  /**
   * The view pglite-socket gets. Each socket statement takes the gate, and keeps it while
   * the session is inside a transaction, so psql never lands inside an app transaction
   * and app calls wait for a psql transaction to end.
   */
  socketView(): SocketDatabase {
    const db = this.db;
    const gate = this.gate;
    // pglite-socket sends one statement at a time, so one pending take covers every caller.
    let taking: Promise<void> | null = null;
    const take = () =>
      (taking ??= gate.acquire().then(() => {
        this.socketHoldsGate = true;
      }));
    const releaseUnlessInTransaction = () => {
      if (this.socketHoldsGate && !db.isInTransaction()) {
        this.socketHoldsGate = false;
        taking = null;
        gate.release();
      }
    };
    return {
      waitReady: db.waitReady,
      // While the socket waits at the gate, an open transaction is the app's, not the socket's.
      isInTransaction: () => this.socketHoldsGate && db.isInTransaction(),
      execProtocolRawStream: (message, options) => db.execProtocolRawStream(message, options),
      async runExclusive(callback) {
        await take();
        try {
          return await db.runExclusive(callback);
        } finally {
          releaseUnlessInTransaction();
        }
      },
      async exec(sql, options) {
        await take();
        try {
          return await db.exec(sql, options);
        } finally {
          releaseUnlessInTransaction();
        }
      },
    };
  }

  /**
   * Takes the gate for an app call. Waiting on the app's own work, however long, is normal;
   * only a psql or GUI session holding the gate past the busy timeout fails the call.
   * @throws GateTimeoutError when a socket session holds the gate past the busy timeout
   */
  private async acquireForApp(): Promise<void> {
    for (;;) {
      try {
        await this.gate.acquire(this.timeouts.busyMilliseconds);
        return;
      } catch (err) {
        if (!(err instanceof GateTimeoutError) || this.socketHoldsGate) throw err;
      }
    }
  }

  private open(id: string): OpenTransaction {
    const open = this.transactions.get(id);
    if (!open) throw new TransactionClosedError(id);
    return open;
  }

  private async runIn<T>(id: string, work: (tx: Transaction) => Promise<T>): Promise<T> {
    const open = this.open(id);
    clearTimeout(open.idleTimer);
    try {
      return await work(open.tx);
    } finally {
      if (this.transactions.has(id)) this.armIdleTimer(id);
    }
  }

  private async end(id: string, commit: boolean): Promise<void> {
    const open = this.open(id);
    clearTimeout(open.idleTimer);
    this.transactions.delete(id);
    await open.finish(commit);
  }

  private armIdleTimer(id: string): void {
    const open = this.open(id);
    open.idleTimer = setTimeout(() => {
      this.rollback(id).catch((err: unknown) => {
        console.error(`Could not roll back an idle app transaction: ${String(err)}`);
      });
    }, this.timeouts.idleTransactionMilliseconds);
  }
}

export interface QueryResult<T> {
  readonly rows: T[];
}

export interface Queryable {
  query<T>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
  exec(sql: string): Promise<unknown>;
}

export interface DbClient extends Queryable {
  /** Runs `fn` all or nothing: a throw from `fn` rolls back every statement it ran on `tx`. */
  transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T>;
  /** Finishes writing to storage and lets go of it. */
  close(): Promise<void>;
}

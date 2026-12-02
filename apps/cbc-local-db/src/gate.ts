export class GateTimeoutError extends Error {
  readonly waitedMilliseconds: number;

  constructor(waitedMilliseconds: number) {
    super('gate: the database stayed busy for too long.');
    this.waitedMilliseconds = waitedMilliseconds;
    this.name = 'GateTimeoutError';
  }
}

interface Waiter {
  grant: () => void;
}

/** A lock that hands itself to waiters in the order they asked. */
export class Gate {
  private held = false;
  private readonly waiters: Waiter[] = [];

  /**
   * Waits until the gate is free and takes it.
   * @param timeoutMilliseconds give up after this long; omit to wait as long as it takes
   * @throws GateTimeoutError when the gate stays taken past the timeout
   */
  acquire(timeoutMilliseconds?: number): Promise<void> {
    if (!this.held) {
      this.held = true;
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const waiter: Waiter = { grant: resolve };
      this.waiters.push(waiter);
      if (timeoutMilliseconds === undefined) return;
      const timer = setTimeout(() => {
        this.waiters.splice(this.waiters.indexOf(waiter), 1);
        reject(new GateTimeoutError(timeoutMilliseconds));
      }, timeoutMilliseconds);
      waiter.grant = () => {
        clearTimeout(timer);
        resolve();
      };
    });
  }

  release(): void {
    const next = this.waiters.shift();
    if (next) next.grant();
    else this.held = false;
  }
}

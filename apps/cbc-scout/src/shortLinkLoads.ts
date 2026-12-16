export interface ShortLinkLoad {
  readonly choiceCount: number;
}

export interface FinishedShortLinkLoad {
  /** No area became active, by a link or by the counter, since the load started. */
  readonly isLatestChoice: boolean;
  /** No other short link is still loading, so the loading notice can go. */
  readonly isLastPending: boolean;
}

/**
 * Tracks short links whose outlines are loading, so one that arrives after the counter made another area active
 * does not take that choice away. Only a choice that took effect counts: a link that failed to read changes nothing.
 */
export class ShortLinkLoads {
  #choiceCount = 0;
  #pendingCount = 0;

  start(): ShortLinkLoad {
    this.#pendingCount += 1;
    return { choiceCount: this.#choiceCount };
  }

  finish(load: ShortLinkLoad): FinishedShortLinkLoad {
    this.#pendingCount -= 1;
    return { isLatestChoice: load.choiceCount === this.#choiceCount, isLastPending: this.#pendingCount === 0 };
  }

  /** Call when an area or circle becomes active. */
  recordChoice(): void {
    this.#choiceCount += 1;
  }
}

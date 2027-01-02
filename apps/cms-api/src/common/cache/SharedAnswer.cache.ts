interface CacheEntry<Answer> {
  readonly answer: Promise<Answer>;
  readonly expiresAt: number;
}

/**
 * Answers kept in this process for a fixed time. It holds running computations
 * too, so callers that arrive together share one; a failed one is not kept.
 * Callers check access before they ask, and keep the set of keys small and fixed.
 */
export class SharedAnswerCache<Answer> {
  private readonly entries = new Map<string, CacheEntry<Answer>>();

  constructor(private readonly ttlMs: number) {}

  answerOf(key: string, now: number, compute: () => Promise<Answer>): Promise<Answer> {
    const cached = this.entries.get(key);
    if (cached !== undefined && cached.expiresAt > now) return cached.answer;

    this.dropExpired(now);
    const entry: CacheEntry<Answer> = { answer: compute(), expiresAt: now + this.ttlMs };
    this.entries.set(key, entry);
    entry.answer.catch(() => {
      if (this.entries.get(key) === entry) this.entries.delete(key);
    });
    return entry.answer;
  }

  /** A computation still running is forgotten with the rest. */
  clear(): void {
    this.entries.clear();
  }

  private dropExpired(now: number): void {
    for (const [key, { expiresAt }] of this.entries) {
      if (expiresAt <= now) this.entries.delete(key);
    }
  }
}

/** Limiteur « N requêtes par fenêtre glissante ». */
export class RateLimiter {
  private stamps: number[] = [];
  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  /** Réserve une requête. Renvoie 0 si c'est bon, sinon le temps d'attente en ms. */
  tryAcquire(): number {
    const t = this.now();
    this.stamps = this.stamps.filter((s) => t - s < this.windowMs);
    if (this.stamps.length >= this.limit) return this.windowMs - (t - this.stamps[0]);
    this.stamps.push(t);
    return 0;
  }
}

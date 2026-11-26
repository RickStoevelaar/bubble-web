/** Consecutive failing frames (~0.5 s at 60 Hz) before the player is offered a reload. */
export const FATAL_AFTER_FAILURES = 30;

export interface FrameGuardOptions {
  /** Called once when `limit` frames in a row failed (shows the RELOAD overlay). */
  onFatal: () => void;
  log?: (msg: string, err: unknown) => void;
  limit?: number;
}

/**
 * Runs one animation frame's work so that an exception can neither stop the loop nor go unnoticed: the error is
 * logged once (again only when it changes), and a persistent failure raises the fatal overlay once.
 */
export class FrameGuard {
  private failures = 0;
  private lastMessage: string | null = null;
  private fatalShown = false;
  private readonly log: (msg: string, err: unknown) => void;
  private readonly limit: number;

  constructor(private readonly opts: FrameGuardOptions) {
    this.log = opts.log ?? ((msg, err) => console.error(msg, err));
    this.limit = opts.limit ?? FATAL_AFTER_FAILURES;
  }

  run(fn: () => void): void {
    try {
      fn();
      this.failures = 0;
    } catch (err) {
      this.failures++;
      const msg = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
      if (msg !== this.lastMessage) {
        this.lastMessage = msg;
        this.log("frame failed", err);
      }
      if (this.failures >= this.limit && !this.fatalShown) {
        this.fatalShown = true;
        try {
          this.opts.onFatal();
        } catch {
          // the overlay is best effort; the loop must go on
        }
      }
    }
  }
}

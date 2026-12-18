const INTERVAL_MS = 100;

export class EventLoopMonitor {
  private timer: ReturnType<typeof setInterval> | undefined;
  private expectedAt = 0;
  private _maxLagMs = 0;
  private _totalLagMs = 0;
  private _samples = 0;

  /** Longest single stall observed, in ms */
  get maxLagMs(): number {
    return this._maxLagMs;
  }

  /** Sum of all stalls — how much of the wall clock the loop was unavailable */
  get totalLagMs(): number {
    return this._totalLagMs;
  }

  get samples(): number {
    return this._samples;
  }

  start(): void {
    if (this.timer) {
      return;
    }
    this.expectedAt = performance.now() + INTERVAL_MS;
    this.timer = setInterval(() => {
      const lag = Math.max(0, performance.now() - this.expectedAt);
      this.expectedAt = performance.now() + INTERVAL_MS;
      this._maxLagMs = Math.max(this._maxLagMs, lag);
      this._totalLagMs += lag;
      this._samples += 1;
    }, INTERVAL_MS);
    // don't hold the process open on the CLI/test hosts
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  format(): string {
    return `max ${Math.round(this._maxLagMs)} ms, total ${Math.round(
      this._totalLagMs
    )} ms over ${this._samples} samples`;
  }
}

/**
 * Heap usage of the host process, or `unavailable` where there is no
 * `process`, as on the web extension host.
 */
export function formatMemoryUsage(): string {
  const usage = globalThis.process?.memoryUsage?.();
  if (!usage) {
    return 'unavailable';
  }
  const mib = (bytes: number) => `${Math.round(bytes / 1024 / 1024)} MiB`;
  return `heapUsed ${mib(usage.heapUsed)}, heapTotal ${mib(
    usage.heapTotal
  )}, rss ${mib(usage.rss)}`;
}

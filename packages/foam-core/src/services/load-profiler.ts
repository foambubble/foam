import { IDataStore } from './datastore';
import type { ParseSample } from './markdown-parser';

const SLOWEST_COUNT = 10;

export interface LoadProfileStats {
  /**
   * `totalMs` is the wall clock attributed to reading, as defined in
   * {@link LoadProfiler.formatReport}; `maxMs` is the slowest single read
   */
  read: { count: number; totalMs: number; maxMs: number; totalBytes: number };
  parse: { count: number; totalMs: number; maxMs: number; totalChars: number };
  cache: { hits: number; misses: number };
  /** The slowest parses, descending. At most {@link SLOWEST_COUNT} entries. */
  slowest: ParseSample[];
}

export class LoadProfiler {
  private startedAt: number | undefined;
  private stoppedAt: number | undefined;
  private recording = false;

  private readCount = 0;
  private readMaxMs = 0;
  private readTotalBytes = 0;
  private readsInFlight = 0;
  private readingSince = 0;
  private readMs = 0;

  private parseCount = 0;
  private parseTotalMs = 0;
  private parseTotalChars = 0;
  private cacheHits = 0;
  private cacheMisses = 0;

  private slowest: ParseSample[] = [];

  /**
   * @param now the clock, in ms, for the recording window and for reads. Parse
   * durations arrive already measured in {@link ParseSample}, and must be on
   * the same clock.
   */
  constructor(private readonly now: () => number = () => performance.now()) {}

  /**
   * Samples taken outside a start/stop window are ignored.
   */
  start(): void {
    this.startedAt = this.now();
    this.stoppedAt = undefined;
    this.recording = true;
    this.readingSince = this.startedAt;
  }

  stop(): void {
    this.stoppedAt = this.now();
    if (this.recording && this.readsInFlight > 0) {
      this.readMs += this.stoppedAt - this.readingSince;
    }
    this.recording = false;
  }

  /**
   * Wall clock between {@link start} and {@link stop}, or up to now if the
   * profiler is still running. `0` if it was never started.
   */
  get wallMs(): number {
    if (this.startedAt === undefined) {
      return 0;
    }
    return (this.stoppedAt ?? this.now()) - this.startedAt;
  }

  private readStarted(): number {
    const t = this.now();
    if (this.readsInFlight++ === 0) {
      this.readingSince = t;
    }
    return t;
  }

  private readSettled(readStart: number, bytes: number): void {
    this.readsInFlight -= 1;
    if (!this.recording) {
      return;
    }
    const t = this.now();
    if (this.readsInFlight === 0) {
      this.readMs += t - this.readingSince;
    }
    this.readCount += 1;
    this.readMaxMs = Math.max(this.readMaxMs, t - readStart);
    this.readTotalBytes += bytes;
  }

  recordParse(sample: ParseSample): void {
    if (!this.recording) {
      return;
    }
    if (this.readsInFlight > 0) {
      const t = this.now();
      this.readMs += t - sample.ms - this.readingSince;
      this.readingSince = t;
    }
    this.parseCount += 1;
    this.parseTotalMs += sample.ms;
    this.parseTotalChars += sample.chars;
    sample.cacheHit ? (this.cacheHits += 1) : (this.cacheMisses += 1);

    if (
      this.slowest.length === SLOWEST_COUNT &&
      sample.ms <= this.slowest[0].ms
    ) {
      return;
    }
    const at = this.slowest.findIndex(s => s.ms > sample.ms);
    this.slowest.splice(at === -1 ? this.slowest.length : at, 0, sample);
    if (this.slowest.length > SLOWEST_COUNT) {
      this.slowest.shift();
    }
  }

  getStats(): LoadProfileStats {
    return {
      read: {
        count: this.readCount,
        totalMs: this.readMs,
        maxMs: this.readMaxMs,
        totalBytes: this.readTotalBytes,
      },
      parse: {
        count: this.parseCount,
        totalMs: this.parseTotalMs,
        maxMs: this.slowest[this.slowest.length - 1]?.ms ?? 0,
        totalChars: this.parseTotalChars,
      },
      cache: { hits: this.cacheHits, misses: this.cacheMisses },
      slowest: [...this.slowest].reverse(),
    };
  }

  /**
   * Returns a data store that reports the cost of every {@link IDataStore.read}
   * to this profiler. All other operations are delegated untouched.
   */
  instrumentDataStore(dataStore: IDataStore): IDataStore {
    return {
      list: pattern => dataStore.list(pattern),
      read: async uri => {
        const start = this.readStarted();
        let content: string | null = null;
        try {
          content = await dataStore.read(uri);
          return content;
        } finally {
          this.readSettled(start, content?.length ?? 0);
        }
      },
      write: (uri, content) => dataStore.write(uri, content),
      delete: uri => dataStore.delete(uri),
      move: (from, to) => dataStore.move(from, to),
      exists: uri => dataStore.exists(uri),
    };
  }

  readonly onParse = (sample: ParseSample): void => this.recordParse(sample);

  /**
   * Each instant between {@link start} and {@link stop} goes to exactly one
   * of three lines, which add up to the wall clock:
   *
   * - `markdown parse`: a parse is running.
   * - `file read`: no parse is running and at least one read is in flight. A
   *   read is in flight until its result is back on the thread, so this
   *   includes waiting for a thread kept busy by something else.
   * - `unaccounted`: neither.
   *
   * The `slowest` read is the latency of a single read.
   */
  formatReport(extra: Record<string, string> = {}): string {
    const stats = this.getStats();
    const wall = this.wallMs;
    const accounted = stats.read.totalMs + stats.parse.totalMs;
    const unaccounted = Math.max(0, wall - accounted);
    const pct = (n: number) => (wall > 0 ? Math.round((n / wall) * 100) : 0);

    const entries: Array<[string, string]> = [
      ['wall clock', ms(wall)],
      [
        'file read',
        `${ms(stats.read.totalMs)} (${pct(stats.read.totalMs)}%) over ${
          stats.read.count
        } files, ${mib(stats.read.totalBytes)}, slowest ${ms(
          stats.read.maxMs
        )}`,
      ],
      [
        'markdown parse',
        `${ms(stats.parse.totalMs)} (${pct(stats.parse.totalMs)}%) over ${
          stats.parse.count
        } notes, ${mchars(stats.parse.totalChars)}, slowest ${ms(
          stats.parse.maxMs
        )}`,
      ],
      ['unaccounted', `${ms(unaccounted)} (${pct(unaccounted)}%)`],
      [
        'parser cache',
        `${stats.cache.hits} hits, ${stats.cache.misses} misses`,
      ],
      ...Object.entries(extra),
    ];

    const width = Math.max(...entries.map(([key]) => key.length)) + 2;
    const lines = ['Foam load report'];
    for (const [key, value] of entries) {
      lines.push(`  ${(key + ':').padEnd(width)}${value}`);
    }

    if (stats.slowest.length > 0) {
      lines.push('  slowest notes to parse:');
      for (const s of stats.slowest) {
        lines.push(
          `    ${ms(s.ms).padStart(10)}  ${mchars(s.chars).padStart(10)}  ${
            s.cacheHit ? '(cached) ' : ''
          }${s.uri.path}`
        );
      }
    }

    const worst = stats.slowest[0];
    if (worst && stats.parse.totalMs > 0) {
      const share = Math.round((worst.ms / stats.parse.totalMs) * 100);
      if (share >= 25) {
        lines.push(
          `  note: ${share}% of all parse time is a single note (${mchars(
            worst.chars
          )})`
        );
      }
    }

    return lines.join('\n');
  }
}

const ms = (n: number) => `${Math.round(n)} ms`;
const mib = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MiB`;
const mchars = (chars: number) =>
  chars >= 1024 * 1024
    ? `${(chars / 1024 / 1024).toFixed(1)} Mchars`
    : `${Math.round(chars / 1024)} Kchars`;

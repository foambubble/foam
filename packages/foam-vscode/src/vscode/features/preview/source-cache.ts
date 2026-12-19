import { Emitter, IDisposable, SourceReader, URI } from '@foam/core';

/**
 * Serves note text synchronously from an asynchronous read. A note not read
 * yet is `undefined`, and asking for it starts the read; a failed read is
 * `null` until the note is deleted from the cache.
 */
export class SourceCache implements IDisposable {
  private readonly texts = new Map<string, string | null>();
  private readonly loading = new Map<string, Promise<void>>();
  private readonly onDidLoadEmitter = new Emitter<void>();

  /** Fires when the last read in flight finishes. */
  readonly onDidLoad = this.onDidLoadEmitter.event;

  constructor(
    private readonly readText: (uri: URI) => Promise<string | null>
  ) {}

  read: SourceReader = uri => {
    const key = uri.toString();
    if (this.texts.has(key)) {
      return this.texts.get(key);
    }
    if (!this.loading.has(key)) {
      const load: Promise<void> = this.readText(uri).then(text => {
        if (this.loading.get(key) !== load) {
          return;
        }
        this.loading.delete(key);
        this.texts.set(key, text);
        if (this.loading.size === 0) {
          this.onDidLoadEmitter.fire();
        }
      });
      this.loading.set(key, load);
    }
    return undefined;
  };

  delete(uri: URI) {
    const key = uri.toString();
    this.texts.delete(key);
    this.loading.delete(key);
  }

  get isLoading(): boolean {
    return this.loading.size > 0;
  }

  /** Resolves once the reads in flight have finished. */
  async loaded(): Promise<void> {
    await Promise.all(this.loading.values());
  }

  dispose() {
    this.onDidLoadEmitter.dispose();
  }
}

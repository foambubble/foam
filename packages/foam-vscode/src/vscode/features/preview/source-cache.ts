import { Emitter, IDisposable, SourceReader, URI } from '@foam/core';
import { ContentCache } from '../../services/content-cache';

/**
 * Serves note text from a {@link ContentCache} synchronously. A note not read
 * yet is `undefined`, and asking for it starts the read; a failed read is
 * `null` until it is forgotten.
 */
export class SourceCache implements IDisposable {
  private readonly failed = new Set<string>();
  private readonly loading = new Map<string, Promise<void>>();
  private readonly onDidLoadEmitter = new Emitter<void>();

  /** Fires when the last read in flight finishes. */
  readonly onDidLoad = this.onDidLoadEmitter.event;

  constructor(private readonly contents: ContentCache) {}

  read: SourceReader = uri => {
    const text = this.contents.peek(uri);
    if (text !== undefined) {
      return text;
    }
    const key = uri.toString();
    if (this.failed.has(key)) {
      return null;
    }
    if (!this.loading.has(key)) {
      const load: Promise<void> = this.contents
        .readAsMarkdown(uri)
        .then(content => {
          if (this.loading.get(key) !== load) {
            return;
          }
          this.loading.delete(key);
          if (content === null) {
            this.failed.add(key);
          }
          if (this.loading.size === 0) {
            this.onDidLoadEmitter.fire();
          }
        });
      this.loading.set(key, load);
    }
    return undefined;
  };

  /** Forgets a failed read of `uri`, and drops a read of it still in flight. */
  forget(uri: URI) {
    const key = uri.toString();
    this.failed.delete(key);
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

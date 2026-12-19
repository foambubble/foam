import { LRUCache } from 'lru-cache';
import { FoamWorkspace, URI } from '@foam/core';
import type { IDisposable } from '@foam/core';

const DEFAULT_MAX_SIZE_IN_CHARS = 10 * 1024 * 1024;

interface CacheEntry {
  content: string;
  lines?: string[];
}

/**
 * The markdown content of workspace resources, stale until the workspace
 * reports the change: for display only, never for parsing or the graph.
 */
export class ContentCache implements IDisposable {
  private cache: LRUCache<string, CacheEntry>;
  private inFlight = new Map<string, Promise<CacheEntry | null>>();
  private listeners: IDisposable[];

  constructor(
    private workspace: FoamWorkspace,
    options: { maxSizeInChars?: number } = {}
  ) {
    this.cache = new LRUCache({
      maxSize: options.maxSizeInChars ?? DEFAULT_MAX_SIZE_IN_CHARS,
      sizeCalculation: entry => Math.max(1, entry.content.length),
    });
    this.listeners = [
      workspace.onDidUpdate(change => this.invalidate(change.new.uri)),
      workspace.onDidDelete(resource => this.invalidate(resource.uri)),
    ];
  }

  /**
   * The content `readAsMarkdown` cached for `uri`, without reading: `undefined`
   * until a read has finished, and again once the workspace reports a change.
   */
  peek(uri: URI): string | undefined {
    return this.cache.get(uri.toString())?.content;
  }

  /** `null` when the resource can't be read. */
  readAsMarkdown(uri: URI): Promise<string | null> {
    if (uri.fragment) {
      return this.workspace.readAsMarkdown(uri);
    }
    return this.getEntry(uri).then(entry =>
      entry === null ? null : entry.content
    );
  }

  /**
   * `null` when the resource can't be read. The array is shared between
   * callers: don't mutate it.
   */
  async readLines(uri: URI): Promise<string[] | null> {
    if (uri.fragment) {
      const content = await this.workspace.readAsMarkdown(uri);
      return content === null ? null : content.split('\n');
    }
    const entry = await this.getEntry(uri);
    if (entry === null) {
      return null;
    }
    entry.lines ??= entry.content.split('\n');
    return entry.lines;
  }

  private getEntry(uri: URI): Promise<CacheEntry | null> {
    const key = uri.toString();
    const cached = this.cache.get(key);
    if (cached !== undefined) {
      return Promise.resolve(cached);
    }
    const pending = this.inFlight.get(key);
    if (pending !== undefined) {
      return pending;
    }
    const load = async (): Promise<CacheEntry | null> => {
      try {
        const content = await this.workspace.readAsMarkdown(uri);
        if (content === null) {
          return null;
        }
        const entry: CacheEntry = { content };
        if (this.inFlight.get(key) === promise) {
          this.cache.set(key, entry);
        }
        return entry;
      } finally {
        if (this.inFlight.get(key) === promise) {
          this.inFlight.delete(key);
        }
      }
    };
    const promise = load();
    this.inFlight.set(key, promise);
    return promise;
  }

  private invalidate(uri: URI) {
    const key = uri.toString();
    this.cache.delete(key);
    this.inFlight.delete(key);
  }

  dispose() {
    this.listeners.forEach(listener => listener.dispose());
    this.listeners = [];
    this.cache.clear();
    this.inFlight.clear();
  }
}

const perWorkspace = new WeakMap<FoamWorkspace, ContentCache>();

/**
 * The workspace's shared cache. It needs no disposal: it is collected with
 * the workspace.
 */
export function getContentCacheFor(workspace: FoamWorkspace): ContentCache {
  let cache = perWorkspace.get(workspace);
  if (cache === undefined) {
    cache = new ContentCache(workspace);
    perWorkspace.set(workspace, cache);
  }
  return cache;
}

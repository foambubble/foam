import { debounce } from 'lodash';
import { LRUCache } from 'lru-cache';
import { ExtensionContext } from 'vscode';
import { URI } from '@foam/core';
import { ParserCache, ParserCacheEntry } from '@foam/core';
import { Resource, ResourceJson } from '@foam/core';
import { Logger } from '@foam/core';
import { deleteFile, dirExists, readFile, writeFile } from './editor';
import { fromVsCodeUri } from '../utils/vsc-utils';

/**
 * Persists entries in the workspace's extension storage, best effort: an
 * unreadable cache file is discarded and its notes are parsed again.
 */
export default class VsCodeBasedParserCache implements ParserCache {
  /**
   * Bump when the cached `Resource` or what the parser produces changes: a
   * stored version that differs discards the persisted cache on startup.
   */
  static CACHE_VERSION = 10;
  static CACHE_VERSION_KEY = 'foam-cache-version';
  static CACHE_DIR_NAME = 'parser-cache';
  static BUCKET_COUNT = 64;

  private _cache: LRUCache<string, ParserCacheEntry>;
  private _cacheDir: URI | undefined;
  private _dirty = new Set<number>();
  private _pendingWrite: Promise<void> = Promise.resolve();

  private constructor(
    private context: ExtensionContext,
    size: number
  ) {
    this._cacheDir = context.storageUri
      ? fromVsCodeUri(context.storageUri).joinPath(
          VsCodeBasedParserCache.CACHE_DIR_NAME
        )
      : undefined;
    this._cache = new LRUCache({
      max: size,
      updateAgeOnGet: true,
      updateAgeOnHas: false,
      dispose: (_entry, key, reason) => {
        if (reason === 'evict') {
          this._dirty.add(bucketOf(key));
        }
      },
    });
  }

  static async create(
    context: ExtensionContext,
    size = 10000
  ): Promise<VsCodeBasedParserCache> {
    const instance = new VsCodeBasedParserCache(context, size);
    await instance.load();
    return instance;
  }

  private async load(): Promise<void> {
    const storedVersion = this.context.workspaceState.get<number>(
      VsCodeBasedParserCache.CACHE_VERSION_KEY,
      0
    );
    if (storedVersion !== VsCodeBasedParserCache.CACHE_VERSION) {
      Logger.debug(
        `Cache version mismatch (stored: ${storedVersion}, current: ${VsCodeBasedParserCache.CACHE_VERSION}) — clearing cache`
      );
      await this.clear();
      if (this._cacheDir && (await dirExists(this._cacheDir))) {
        Logger.warn(
          'Could not remove the outdated parser cache — will retry on next startup'
        );
        return;
      }
      await this.context.workspaceState.update(
        VsCodeBasedParserCache.CACHE_VERSION_KEY,
        VsCodeBasedParserCache.CACHE_VERSION
      );
      return;
    }

    await this.loadBuckets();
    Logger.debug('Cache size: ' + this._cache.size);
  }

  private bucketUri(index: number): URI {
    return this._cacheDir!.joinPath(
      `bucket-${index.toString(16).padStart(2, '0')}.json`
    );
  }

  private async loadBuckets(): Promise<void> {
    if (!this._cacheDir) {
      return;
    }
    await Promise.all(
      [...Array(VsCodeBasedParserCache.BUCKET_COUNT).keys()].map(index =>
        this.loadBucket(index)
      )
    );
  }

  private async loadBucket(index: number): Promise<void> {
    const uri = this.bucketUri(index);
    try {
      const content = await readFile(uri);
      if (content === undefined) {
        return;
      }
      const entries: [string, ParserCacheEntry][] = JSON.parse(content);
      for (const [key, entry] of entries) {
        this._cache.set(key, entry);
      }
    } catch (e) {
      Logger.warn(`Failed to load cache bucket ${uri.toFsPath()}: ${e}`);
      await deleteQuietly(uri);
    }
  }

  async clear(): Promise<void> {
    this.scheduleSync.cancel();
    this._cache.clear();
    this._dirty.clear();
    await this._pendingWrite;
    if (this._cacheDir) {
      await deleteQuietly(this._cacheDir);
    }
  }

  get(uri: URI): ParserCacheEntry | undefined {
    const result = this._cache.get(uri.toString());
    if (result) {
      return {
        checksum: result.checksum,
        resource: Resource.fromJSON(result.resource as ResourceJson),
      };
    }
    return undefined;
  }

  has(uri: URI): boolean {
    return this._cache.has(uri.toString());
  }

  set(uri: URI, entry: ParserCacheEntry): void {
    const key = uri.toString();
    this._cache.set(key, entry);
    this._dirty.add(bucketOf(key));
    this.scheduleSync();
  }

  del(uri: URI): void {
    const key = uri.toString();
    this._cache.delete(key);
    this._dirty.add(bucketOf(key));
    this.scheduleSync();
  }

  /** Persists every pending change now. */
  async flush(): Promise<void> {
    this.scheduleSync.cancel();
    await this.performSync();
  }

  /** Flushes best effort: VS Code doesn't await `dispose`. */
  dispose(): void {
    void this.flush();
  }

  private scheduleSync = debounce(() => {
    void this.performSync();
  }, 1000);

  private performSync(): Promise<void> {
    this._pendingWrite = this._pendingWrite.then(() =>
      this.writeDirtyBuckets()
    );
    return this._pendingWrite;
  }

  private async writeDirtyBuckets(): Promise<void> {
    if (!this._cacheDir || this._dirty.size === 0) {
      return;
    }
    const buckets = new Map<number, [string, ParserCacheEntry][]>();
    for (const index of this._dirty) {
      buckets.set(index, []);
    }
    this._dirty = new Set();
    for (const [key, entry] of this._cache.entries()) {
      buckets.get(bucketOf(key))?.push([key, entry]);
    }
    Logger.debug(`Updating parser cache (${buckets.size} buckets)`);
    await Promise.all(
      [...buckets].map(async ([index, entries]) => {
        try {
          if (entries.length === 0) {
            await deleteQuietly(this.bucketUri(index));
          } else {
            await writeFile(this.bucketUri(index), JSON.stringify(entries));
          }
        } catch (e) {
          Logger.warn(`Failed to write cache bucket ${index}: ${e}`);
          this._dirty.add(index);
        }
      })
    );
  }
}

async function deleteQuietly(uri: URI): Promise<void> {
  try {
    await deleteFile(uri);
  } catch {}
}

function bucketOf(key: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) % VsCodeBasedParserCache.BUCKET_COUNT;
}

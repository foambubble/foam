import { Emitter } from '@foam/core';
import { IDisposable } from '@foam/core';
import { Logger } from '@foam/core';
import { hash } from '@foam/core';
import { EmbeddingProvider, Embedding } from '../services/embedding-provider';
import { EmbeddingCache } from './embedding-cache';
import {
  ProgressCallback,
  CancellationToken,
  CancellationError,
} from '@foam/core';
import { FoamWorkspace } from '@foam/core';
import { URI } from '@foam/core';

export interface SimilarResource {
  uri: URI;
  similarity: number;
}

export interface EmbeddingProgressContext {
  uri: URI;
  title: string;
}

export class FoamEmbeddings implements IDisposable {
  private embeddings: Map<string, Embedding & { uri: URI }> = new Map();

  private onDidUpdateEmitter = new Emitter<void>();
  onDidUpdate = this.onDidUpdateEmitter.event;

  private disposables: IDisposable[] = [];

  constructor(
    private readonly workspace: FoamWorkspace,
    private readonly provider: EmbeddingProvider,
    private readonly cache?: EmbeddingCache
  ) {}

  public getEmbedding(uri: URI): number[] | null {
    const embedding = this.embeddings.get(uri.path);
    return embedding ? embedding.vector : null;
  }

  public hasEmbeddings(): boolean {
    return this.embeddings.size > 0;
  }

  public size(): number {
    return this.embeddings.size;
  }

  /**
   * Up to `topK` resources other than `uri`, most similar first; empty when
   * `uri` has no embedding.
   */
  public getSimilar(uri: URI, topK: number = 10): SimilarResource[] {
    const targetEmbedding = this.getEmbedding(uri);
    if (!targetEmbedding) {
      return [];
    }

    const similarities: SimilarResource[] = [];

    for (const [path, embedding] of this.embeddings.entries()) {
      if (path === uri.path) {
        continue;
      }

      const similarity = this.cosineSimilarity(
        targetEmbedding,
        embedding.vector
      );
      similarities.push({
        uri: embedding.uri,
        similarity,
      });
    }

    similarities.sort((a, b) => b.similarity - a.similarity);
    return similarities.slice(0, topK);
  }

  /**
   * In [-1, 1], higher is more similar; 0 when either vector is all zeros.
   * @throws Error when the vectors differ in length.
   */
  public cosineSimilarity(a: number[], b: number[]): number {
    if (a.length !== b.length) {
      throw new Error('Vectors must have the same length');
    }

    let dotProduct = 0;
    let normA = 0;
    let normB = 0;

    for (let i = 0; i < a.length; i++) {
      dotProduct += a[i] * b[i];
      normA += a[i] * a[i];
      normB += b[i] * b[i];
    }

    const denominator = Math.sqrt(normA) * Math.sqrt(normB);
    if (denominator === 0) {
      return 0;
    }

    return dotProduct / denominator;
  }

  /**
   * Re-embeds `uri` unless its cached checksum still matches. `null` when
   * `uri` isn't a note or embedding fails, and when it's gone from the
   * workspace, in which case its embedding is dropped.
   */
  public async updateResource(uri: URI): Promise<Embedding | null> {
    const resource = this.workspace.find(uri);
    if (!resource) {
      this.embeddings.delete(uri.path);
      if (this.cache) {
        this.cache.del(uri);
      }
      this.onDidUpdateEmitter.fire();
      return null;
    }

    if (resource.type !== 'note') {
      return null;
    }

    try {
      const content = await this.workspace.readAsMarkdown(resource.uri);
      const text = this.prepareTextForEmbedding(resource.title, content);
      const textChecksum = hash(text);

      if (this.cache && this.cache.has(uri)) {
        const cached = this.cache.get(uri);
        if (cached.checksum === textChecksum) {
          Logger.debug(
            `Skipping embedding for ${uri.toFsPath()} - content unchanged`
          );
          const embedding: Embedding = {
            vector: cached.embedding,
            createdAt: Date.now(),
          };
          this.embeddings.set(uri.path, { ...embedding, uri: resource.uri });
          return embedding;
        }
      }

      const vector = await this.provider.embed(text);

      const embedding: Embedding = {
        vector,
        createdAt: Date.now(),
      };
      this.embeddings.set(uri.path, { ...embedding, uri: resource.uri });

      if (this.cache) {
        this.cache.set(uri, {
          checksum: textChecksum,
          embedding: vector,
        });
      }

      this.onDidUpdateEmitter.fire();
      return embedding;
    } catch (error) {
      Logger.error(`Failed to update embedding for ${uri.toFsPath()}`, error);
      return null;
    }
  }

  /**
   * Embeds every note whose embedding is missing or stale.
   * @throws CancellationError when `cancellationToken` is cancelled.
   */
  public async update(
    onProgress?: ProgressCallback<EmbeddingProgressContext>,
    cancellationToken?: CancellationToken
  ): Promise<void> {
    const start = Date.now();

    const allResources = Array.from(this.workspace.resources());
    const resources = allResources.filter(r => r.type === 'note');

    Logger.info(
      `Building embeddings for ${resources.length} notes (${allResources.length} total resources)...`
    );

    let skipped = 0;
    let generated = 0;
    let reused = 0;

    for (let i = 0; i < resources.length; i++) {
      if (cancellationToken?.isCancellationRequested) {
        Logger.info(
          `Embedding build cancelled. Processed ${i}/${resources.length} notes.`
        );
        throw new CancellationError('Embedding build cancelled');
      }

      const resource = resources[i];

      onProgress?.({
        current: i + 1,
        total: resources.length,
        context: {
          uri: resource.uri,
          title: resource.title,
        },
      });

      try {
        const content = await this.workspace.readAsMarkdown(resource.uri);
        const text = this.prepareTextForEmbedding(resource.title, content);
        const textChecksum = hash(text);

        if (this.cache && this.cache.has(resource.uri)) {
          const cached = this.cache.get(resource.uri);
          if (cached.checksum === textChecksum) {
            const existing = this.embeddings.get(resource.uri.path);
            if (existing) {
              reused++;
              continue;
            }

            this.embeddings.set(resource.uri.path, {
              uri: resource.uri,
              vector: cached.embedding,
              createdAt: Date.now(),
            });
            skipped++;
            continue;
          }
        }

        const vector = await this.provider.embed(text);
        this.embeddings.set(resource.uri.path, {
          uri: resource.uri,
          vector,
          createdAt: Date.now(),
        });

        if (this.cache) {
          this.cache.set(resource.uri, {
            checksum: textChecksum,
            embedding: vector,
          });
        }

        generated++;
      } catch (error) {
        Logger.error(
          `Failed to generate embedding for ${resource.uri.toFsPath()}`,
          error
        );
      }
    }

    const end = Date.now();
    Logger.info(
      `Embeddings update complete: ${generated} generated, ${skipped} from cache, ${reused} already current (${
        this.embeddings.size
      }/${resources.length} total) in ${end - start}ms`
    );
    this.onDidUpdateEmitter.fire();
  }

  private prepareTextForEmbedding(title: string, content: string): string {
    const parts: string[] = [];

    if (title) {
      parts.push(title);
    }

    if (content) {
      parts.push(content);
    }

    return parts.join('\n\n');
  }

  /**
   * With `keepMonitoring`, the embeddings follow the workspace's adds, updates
   * and deletes until disposed.
   */
  public static fromWorkspace(
    workspace: FoamWorkspace,
    provider: EmbeddingProvider,
    keepMonitoring: boolean = false,
    cache?: EmbeddingCache
  ): FoamEmbeddings {
    const embeddings = new FoamEmbeddings(workspace, provider, cache);

    if (keepMonitoring) {
      embeddings.disposables.push(
        workspace.onDidAdd(resource => {
          embeddings.updateResource(resource.uri);
        }),
        workspace.onDidUpdate(({ new: resource }) => {
          embeddings.updateResource(resource.uri);
        }),
        workspace.onDidDelete(resource => {
          embeddings.embeddings.delete(resource.uri.path);
          embeddings.onDidUpdateEmitter.fire();
        })
      );
    }

    return embeddings;
  }

  public dispose(): void {
    this.onDidUpdateEmitter.dispose();
    this.disposables.forEach(d => d.dispose());
    this.disposables = [];
    this.embeddings.clear();
  }
}

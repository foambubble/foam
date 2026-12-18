import { URI } from '@foam/core';
import { ICache } from '@foam/core';

type Checksum = string;

export interface EmbeddingCacheEntry {
  checksum: Checksum;
  embedding: number[];
}

export type EmbeddingCache = ICache<URI, EmbeddingCacheEntry>;

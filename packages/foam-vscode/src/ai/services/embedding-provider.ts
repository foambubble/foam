export interface EmbeddingProviderInfo {
  name: string;
  type: 'local' | 'remote';
  model: {
    name: string;
    dimensions: number;
  };
  description?: string;
  endpoint?: string;
  metadata?: Record<string, unknown>;
}

export interface EmbeddingProvider {
  embed(text: string): Promise<number[]>;
  isAvailable(): Promise<boolean>;
  getProviderInfo(): EmbeddingProviderInfo;
}

export interface Embedding {
  vector: number[];
  /** Milliseconds since the epoch. */
  createdAt: number;
}

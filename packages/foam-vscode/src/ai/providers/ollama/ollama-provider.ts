import {
  EmbeddingProvider,
  EmbeddingProviderInfo,
} from '../../services/embedding-provider';
import { Logger } from '@foam/core';

export interface OllamaConfig {
  url: string;
  model: string;
  /** Milliseconds. */
  timeout: number;
}

export const DEFAULT_OLLAMA_CONFIG: OllamaConfig = {
  url: 'http://localhost:11434',
  model: 'nomic-embed-text',
  timeout: 30000,
};

const MAX_INPUT_CHARS = 6000;

export class OllamaEmbeddingProvider implements EmbeddingProvider {
  private config: OllamaConfig;

  constructor(config: Partial<OllamaConfig> = {}) {
    this.config = { ...DEFAULT_OLLAMA_CONFIG, ...config };
  }

  async embed(text: string): Promise<number[]> {
    const input = text.substring(0, MAX_INPUT_CHARS).normalize();

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(
        () => controller.abort(),
        this.config.timeout
      );

      const response = await fetch(`${this.config.url}/api/embed`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: this.config.model,
          input: [input],
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`AI service error (${response.status}): ${errorText}`);
      }

      const data = await response.json();
      if (data.embeddings == null) {
        throw new Error(
          `Invalid response from AI service: ${JSON.stringify(data)}`
        );
      }
      return data.embeddings[0];
    } catch (error) {
      if (error instanceof Error) {
        if (error.name === 'AbortError') {
          throw new Error(
            'AI service took too long to respond. It may be busy processing another request.'
          );
        }
        if (
          error.message.includes('fetch') ||
          error.message.includes('ECONNREFUSED')
        ) {
          throw new Error(
            `Cannot connect to Ollama at ${this.config.url}. Make sure Ollama is installed and running.`
          );
        }
      }
      throw error;
    }
  }

  async isAvailable(): Promise<boolean> {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);

      const response = await fetch(`${this.config.url}/api/tags`, {
        method: 'GET',
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        Logger.warn(
          `Ollama API returned status ${response.status} when checking availability`
        );
        return false;
      }

      return true;
    } catch (error) {
      Logger.debug(
        `Ollama not available at ${this.config.url}: ${
          error instanceof Error ? error.message : 'Unknown error'
        }`
      );
      return false;
    }
  }

  getProviderInfo(): EmbeddingProviderInfo {
    return {
      name: 'Ollama',
      type: 'local',
      model: {
        name: this.config.model,
        // nomic-embed-text produces 768-dimensional embeddings
        dimensions: 768,
      },
      description: 'Local embedding provider using Ollama',
      endpoint: this.config.url,
      metadata: {
        timeout: this.config.timeout,
      },
    };
  }

  getConfig(): OllamaConfig {
    return { ...this.config };
  }
}

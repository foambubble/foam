export interface Progress<T = unknown> {
  /** Current item being processed (1-indexed) */
  current: number;
  total: number;
  context?: T;
}

export type ProgressCallback<T = unknown> = (progress: Progress<T>) => void;

export interface CancellationToken {
  readonly isCancellationRequested: boolean;
}

export class CancellationError extends Error {
  constructor(message: string = 'Operation cancelled') {
    super(message);
    this.name = 'CancellationError';
  }
}

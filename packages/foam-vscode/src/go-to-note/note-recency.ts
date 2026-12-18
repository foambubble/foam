import { URI } from '@foam/core';

const DEFAULT_LIMIT = 50;

const keyOf = (uri: URI) => uri.asPlain().toString();

/**
 * The notes visited, most recent first, up to a limit. A URI's fragment and
 * query are ignored.
 */
export class NoteRecency {
  private keys: string[] = [];

  constructor(private readonly limit: number = DEFAULT_LIMIT) {}

  visit(uri: URI): void {
    const key = keyOf(uri);
    this.keys = [key, ...this.keys.filter(k => k !== key)].slice(0, this.limit);
  }

  /**
   * 0 for the most recent note. A note not remembered ranks behind every note
   * that is, tied with the others not remembered.
   */
  rank(uri: URI): number {
    const index = this.keys.indexOf(keyOf(uri));
    return index === -1 ? Number.MAX_SAFE_INTEGER : index;
  }
}

import sha1 from 'js-sha1';

export function isNotNull<T>(value: T | null): value is T {
  return value != null;
}

export function isSome<T>(
  value: T | null | undefined | void
): value is NonNullable<T> {
  return value != null;
}

export function isNone<T>(
  value: T | null | undefined | void
): value is null | undefined | void {
  return value == null;
}

export function isNumeric(value: string): boolean {
  return /-?\d+$/.test(value);
}

/** The SHA-1 hash of `text`. */
export const hash = (text: string) => sha1.sha1(text);

/**
 * Calls `functions` one at a time, in order, and returns the first result
 * `predicate` accepts (by default, the first that is neither null nor
 * undefined); undefined when none is. The functions after it are not called.
 */
export async function firstFrom<T>(
  functions: Array<() => T | Promise<T>>,
  predicate: (result: T) => boolean = result => result != null
): Promise<T | undefined> {
  for (const fn of functions) {
    const result = await fn();
    if (predicate(result)) {
      return result;
    }
  }
  return undefined;
}

export function* lazyExecutor<T>(functions: Array<() => T>): Generator<T> {
  for (const fn of functions) {
    yield fn();
  }
}

/**
 * Maps `items` through `fn` with at most `limit` calls in flight, returning
 * the results in the order of `items`. Throws when `limit` is not positive.
 */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number = 256,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  if (limit <= 0) {
    throw new Error(`mapWithConcurrency: limit must be > 0, got ${limit}`);
  }
  const results: R[] = new Array(items.length);
  let next = 0;
  const workers = new Array(Math.min(limit, items.length))
    .fill(0)
    .map(async () => {
      while (true) {
        const i = next++;
        if (i >= items.length) return;
        results[i] = await fn(items[i]);
      }
    });
  await Promise.all(workers);
  return results;
}

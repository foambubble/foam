import { URI } from '@foam/core';
import { SourceCache } from './source-cache';

describe('SourceCache', () => {
  const a = URI.parse('vscode-vfs://github/foambubble/notes/a.md', null);
  const b = URI.parse('vscode-vfs://github/foambubble/notes/b.md', null);

  const settle = () => new Promise(resolve => setTimeout(resolve));

  const manualReads = () => {
    const pending: ((text: string | null) => void)[] = [];
    const read = (_uri: URI) =>
      new Promise<string | null>(resolve => pending.push(resolve));
    return { pending, read };
  };

  it('returns undefined until the text is read, then the text', async () => {
    const cache = new SourceCache(async uri => `text of ${uri.path}`);

    expect(cache.read(a)).toBeUndefined();
    expect(cache.isLoading).toBe(true);
    await cache.loaded();

    expect(cache.isLoading).toBe(false);
    expect(cache.read(a)).toBe('text of /foambubble/notes/a.md');
  });

  it('reads each note once', async () => {
    const read = vi.fn(async () => 'text');
    const cache = new SourceCache(read);

    cache.read(a);
    cache.read(a);
    await cache.loaded();
    cache.read(a);

    expect(read).toHaveBeenCalledTimes(1);
  });

  it('remembers a failed read as null', async () => {
    const read = vi.fn(async () => null);
    const cache = new SourceCache(read);

    cache.read(a);
    await cache.loaded();

    expect(cache.read(a)).toBeNull();
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('fires onDidLoad once, when no read is left in flight', async () => {
    const { pending, read } = manualReads();
    const cache = new SourceCache(read);
    const onDidLoad = vi.fn();
    cache.onDidLoad(onDidLoad);

    cache.read(a);
    cache.read(b);
    pending[0]('a');
    await settle();
    expect(onDidLoad).not.toHaveBeenCalled();

    pending[1]('b');
    await settle();
    expect(onDidLoad).toHaveBeenCalledTimes(1);
  });

  it('reads a note again after it is deleted', async () => {
    let version = 0;
    const cache = new SourceCache(async () => `version ${++version}`);

    cache.read(a);
    await cache.loaded();
    cache.delete(a);

    expect(cache.read(a)).toBeUndefined();
    await cache.loaded();
    expect(cache.read(a)).toBe('version 2');
  });

  it('drops a read that finishes after its note was deleted', async () => {
    const { pending, read } = manualReads();
    const cache = new SourceCache(read);

    cache.read(a);
    cache.delete(a);
    cache.read(a);
    pending[1]('new');
    pending[0]('old');
    await settle();

    expect(cache.read(a)).toBe('new');
  });
});

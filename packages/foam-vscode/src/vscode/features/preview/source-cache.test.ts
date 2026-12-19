import { URI, createMarkdownParser } from '@foam/core';
import {
  createTestWorkspace,
  InMemoryDataStore,
} from '../../../test/test-utils';
import { ContentCache } from '../../services/content-cache';
import { SourceCache } from './source-cache';

describe('SourceCache', () => {
  const root = URI.parse('vscode-vfs://github/foambubble/notes', null);
  const a = root.joinPath('a.md');
  const b = root.joinPath('b.md');
  const parser = createMarkdownParser();

  const settle = () => new Promise(resolve => setTimeout(resolve));

  const sourcesReading = (read: (uri: URI) => Promise<string | null>) => {
    class ReadingDataStore extends InMemoryDataStore {
      read(uri: URI) {
        return read(uri);
      }
    }
    const workspace = createTestWorkspace([root], new ReadingDataStore())
      .set(parser.parse(a, ''))
      .set(parser.parse(b, ''));
    return {
      workspace,
      sources: new SourceCache(new ContentCache(workspace)),
    };
  };

  const manualReads = () => {
    const pending: ((text: string | null) => void)[] = [];
    const read = (_uri: URI) =>
      new Promise<string | null>(resolve => pending.push(resolve));
    return { pending, read };
  };

  it('returns undefined until the text is read, then the text', async () => {
    const { sources } = sourcesReading(async uri => `text of ${uri.path}`);

    expect(sources.read(a)).toBeUndefined();
    expect(sources.isLoading).toBe(true);
    await sources.loaded();

    expect(sources.isLoading).toBe(false);
    expect(sources.read(a)).toBe('text of /foambubble/notes/a.md');
  });

  it('reads each note once', async () => {
    const read = vi.fn(async () => 'text');
    const { sources } = sourcesReading(read);

    sources.read(a);
    sources.read(a);
    await sources.loaded();
    sources.read(a);

    expect(read).toHaveBeenCalledTimes(1);
  });

  it('remembers a failed read as null', async () => {
    const read = vi.fn(async () => null);
    const { sources } = sourcesReading(read);

    sources.read(a);
    await sources.loaded();

    expect(sources.read(a)).toBeNull();
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('fires onDidLoad once, when no read is left in flight', async () => {
    const { pending, read } = manualReads();
    const { sources } = sourcesReading(read);
    const onDidLoad = vi.fn();
    sources.onDidLoad(onDidLoad);

    sources.read(a);
    sources.read(b);
    pending[0]('a');
    await settle();
    expect(onDidLoad).not.toHaveBeenCalled();

    pending[1]('b');
    await settle();
    expect(onDidLoad).toHaveBeenCalledTimes(1);
  });

  it('reads a note again once the workspace updates it', async () => {
    let version = 0;
    const { workspace, sources } = sourcesReading(
      async () => `version ${++version}`
    );

    sources.read(a);
    await sources.loaded();
    workspace.set(parser.parse(a, 'changed'));

    expect(sources.read(a)).toBeUndefined();
    await sources.loaded();
    expect(sources.read(a)).toBe('version 2');
  });

  it('reads a note again once its failed read is forgotten', async () => {
    const read = vi.fn(async () => null);
    const { sources } = sourcesReading(read);

    sources.read(a);
    await sources.loaded();
    sources.forget(a);

    expect(sources.read(a)).toBeUndefined();
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('drops a read that finishes after its note changed', async () => {
    const { pending, read } = manualReads();
    const { workspace, sources } = sourcesReading(read);

    sources.read(a);
    workspace.set(parser.parse(a, 'changed'));
    sources.forget(a);
    sources.read(a);
    pending[1]('new');
    pending[0]('old');
    await settle();

    expect(sources.read(a)).toBe('new');
  });
});

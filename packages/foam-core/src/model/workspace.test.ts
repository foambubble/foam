import { FoamWorkspace } from './workspace';
import { Logger } from '../utils/log';
import { URI } from './uri';
import {
  createNoteFromMarkdown,
  createTestNote,
  createTestWorkspace,
} from '../../test/test-utils';

Logger.setLevel('error');

describe('Workspace resources', () => {
  it('should allow adding notes to the workspace', () => {
    const ws = createTestWorkspace();
    ws.set(createTestNote({ uri: '/page-a.md' }));
    ws.set(createTestNote({ uri: '/page-b.md' }));
    ws.set(createTestNote({ uri: '/page-c.md' }));

    expect(
      ws
        .list()
        .map(n => n.uri.path)
        .sort()
    ).toEqual(['/page-a.md', '/page-b.md', '/page-c.md']);
  });

  it('should includes all notes when listing resources', () => {
    const ws = createTestWorkspace();
    ws.set(createTestNote({ uri: '/page-a.md' }));
    ws.set(createTestNote({ uri: '/file.pdf' }));

    expect(
      ws
        .list()
        .map(n => n.uri.path)
        .sort()
    ).toEqual(['/file.pdf', '/page-a.md']);
  });

  it('should fail when trying to get a non-existing note', () => {
    const noteA = createTestNote({
      uri: '/path/to/page-a.md',
    });
    const ws = createTestWorkspace();
    ws.set(noteA);

    const uri = URI.file('/path/to/another/page-b.md');
    expect(ws.exists(uri)).toBeFalsy();
    expect(ws.find(uri)).toBeNull();
    expect(() => ws.get(uri)).toThrow();
  });

  it('should work with a resource named like a JS prototype property', () => {
    const ws = createTestWorkspace();
    const noteA = createTestNote({ uri: '/somewhere/constructor.md' });
    ws.set(noteA);
    expect(ws.list()).toEqual([noteA]);
  });

  it('should not return files with same suffix when listing by ID - #851', () => {
    const ws = createTestWorkspace()
      .set(createTestNote({ uri: 'test-file.md' }))
      .set(createTestNote({ uri: 'file.md' }));
    expect(ws.listByIdentifier('file').length).toEqual(1);
  });

  it('should support dendron-style names', () => {
    const ws = createTestWorkspace()
      .set(createTestNote({ uri: 'note.pdf' }))
      .set(createTestNote({ uri: 'note.md' }))
      .set(createTestNote({ uri: 'note.yo.md' }))
      .set(createTestNote({ uri: 'note2.md' }));
    for (const [reference, path] of [
      ['note', '/note.md'],
      ['note.md', '/note.md'],
      ['note.yo', '/note.yo.md'],
      ['note.yo.md', '/note.yo.md'],
      ['note.pdf', '/note.pdf'],
      ['note2', '/note2.md'],
    ]) {
      expect(ws.listByIdentifier(reference)[0].uri.path).toEqual(path);
      expect(ws.find(reference).uri.path).toEqual(path);
    }
  });

  it('should keep the fragment information when finding a resource', () => {
    const ws = createTestWorkspace()
      .set(createTestNote({ uri: 'test-file.md' }))
      .set(createTestNote({ uri: 'file.md' }));

    const res = ws.find('test-file#my-section');
    expect(res.uri.fragment).toEqual('my-section');
  });

  it('should find absolute files even when no basedir is provided', () => {
    const noteA = createTestNote({ uri: '/a/path/to/file.md' });
    const ws = createTestWorkspace().set(noteA);

    expect(ws.find('/a/path/to/file.md').uri.path).toEqual(noteA.uri.path);
  });
});

describe('URI-like objects', () => {
  it('should find a resource by a URI-like object that is not an instance of URI', () => {
    const ws = createTestWorkspace();
    const note = createTestNote({ uri: '/path/to/page-a.md' });
    ws.set(note);

    const uriLike = { ...note.uri } as URI;
    expect(uriLike instanceof URI).toBeFalsy();
    expect(ws.find(uriLike)?.uri.path).toEqual('/path/to/page-a.md');
  });

  it('should not treat a URI-like object as an identifier string', () => {
    const ws = createTestWorkspace();
    const note = createTestNote({ uri: '/path/to/page-a.md' });
    ws.set(note);

    const uriLike = { ...note.uri } as URI;
    expect(() => ws.find(uriLike)).not.toThrow();
  });
});

describe('Identifier computation', () => {
  it('should compute the minimum identifier to resolve a name clash', () => {
    const first = createTestNote({
      uri: '/path/to/page-a.md',
    });
    const second = createTestNote({
      uri: '/another/way/for/page-a.md',
    });
    const third = createTestNote({
      uri: '/another/path/for/page-a.md',
    });
    const ws = new FoamWorkspace([], '.md').set(first).set(second).set(third);

    expect(ws.getIdentifier(first.uri)).toEqual('to/page-a');
    expect(ws.getIdentifier(second.uri)).toEqual('way/for/page-a');
    expect(ws.getIdentifier(third.uri)).toEqual('path/for/page-a');
  });

  it('should support sections in identifier computation', () => {
    const first = createTestNote({
      uri: '/path/to/page-a.md',
    });
    const second = createTestNote({
      uri: '/another/way/for/page-a.md',
    });
    const third = createTestNote({
      uri: '/another/path/for/page-a.md',
    });
    const ws = new FoamWorkspace([], '.md').set(first).set(second).set(third);

    expect(
      ws.getIdentifier(first.uri.with({ fragment: 'section name' }))
    ).toEqual('to/page-a#section name');
  });

  const needle = '/project/car/todo';

  test.each([
    [['/project/home/todo', '/other/todo', '/something/else'], 'car/todo'],
    [['/family/car/todo', '/other/todo'], 'project/car/todo'],
    [[], 'todo'],
  ])('should find shortest identifier', (haystack, id) => {
    expect(FoamWorkspace.getShortestIdentifier(needle, haystack)).toEqual(id);
  });

  it('should ignore same string in haystack', () => {
    const haystack = [
      needle,
      '/project/home/todo',
      '/other/todo',
      '/something/else',
    ];
    const identifier = FoamWorkspace.getShortestIdentifier(needle, haystack);
    expect(identifier).toEqual('car/todo');
  });

  it('should return the best guess when no solution is possible', () => {
    /**
     * In this case there is no way to uniquely identify the element,
     * our fallback is to just return the "least wrong" result, basically
     * a full identifier
     * This is an edge case that should never happen in a real repo
     */
    const haystack = [
      '/parent/' + needle,
      '/project/home/todo',
      '/other/todo',
      '/something/else',
    ];
    const identifier = FoamWorkspace.getShortestIdentifier(needle, haystack);
    expect(identifier).toEqual('project/car/todo');
  });

  it('should ignore elements from the exclude list', () => {
    const workspace = new FoamWorkspace([], '.md');
    const noteA = createTestNote({ uri: '/path/to/note-a.md' });
    const noteB = createTestNote({ uri: '/path/to/note-b.md' });
    const noteC = createTestNote({ uri: '/path/to/note-c.md' });
    const noteD = createTestNote({ uri: '/path/to/note-d.md' });
    const noteABis = createTestNote({ uri: '/path/to/another/note-a.md' });

    workspace.set(noteA).set(noteB).set(noteC).set(noteD);
    expect(workspace.getIdentifier(noteABis.uri)).toEqual('another/note-a');
    expect(
      workspace.getIdentifier(noteABis.uri, [noteB.uri, noteA.uri])
    ).toEqual('note-a');
  });

  it('should handle case-sensitive filenames correctly (#1303)', () => {
    const workspace = new FoamWorkspace([], '.md');
    const noteUppercase = createTestNote({ uri: '/a/Note.md' });
    const noteLowercase = createTestNote({ uri: '/b/note.md' });

    workspace.set(noteUppercase).set(noteLowercase);

    // Should find exact case matches
    expect(workspace.listByIdentifier('Note').length).toEqual(1);
    expect(workspace.listByIdentifier('Note')[0].uri.path).toEqual(
      '/a/Note.md'
    );

    expect(workspace.listByIdentifier('note').length).toEqual(1);
    expect(workspace.listByIdentifier('note')[0].uri.path).toEqual(
      '/b/note.md'
    );

    // Should not treat them as the same identifier
    expect(workspace.listByIdentifier('Note')[0]).not.toEqual(
      workspace.listByIdentifier('note')[0]
    );
  });

  it('should generate correct identifiers for case-sensitive files', () => {
    const workspace = new FoamWorkspace([], '.md');
    const noteUppercase = createTestNote({ uri: '/a/Note.md' });
    const noteLowercase = createTestNote({ uri: '/b/note.md' });

    workspace.set(noteUppercase).set(noteLowercase);

    // Each should have a unique identifier without directory disambiguation
    // since they differ by case, they are not considered conflicting
    expect(workspace.getIdentifier(noteUppercase.uri)).toEqual('Note');
    expect(workspace.getIdentifier(noteLowercase.uri)).toEqual('note');
  });

  describe('getIdentifiers', () => {
    it('computes the same identifier as getIdentifier for each URI, in order', () => {
      const workspace = new FoamWorkspace([], '.md');
      [
        '/path/to/page-a.md',
        '/another/way/for/page-a.md',
        '/another/path/for/page-a.md',
        '/a/Note.md',
        '/b/note.md',
        '/x/a/README.md',
        '/a/README.md',
        '/y/README.md',
        '/notes/report.pdf.md',
        '/unique.md',
      ].forEach(uri => workspace.set(createTestNote({ uri })));
      workspace.set(
        createTestNote({ uri: '/docs/report.pdf', type: 'attachment' })
      );
      const uris = [
        ...workspace.list().map(r => r.uri),
        URI.file('/elsewhere/to/page-a.md'),
        URI.file('/m/missing.md'),
        URI.file('/n/missing.md'),
        URI.file('/path/to/page-a.md').with({ fragment: 'section name' }),
        URI.file('/a/README.md'),
      ];

      expect(workspace.getIdentifiers(uris)).toEqual(
        uris.map(uri => workspace.getIdentifier(uri))
      );
    });

    it('computes the same identifier as getIdentifier for many notes sharing a basename', () => {
      const workspace = new FoamWorkspace([], '.md');
      const segments = ['a', 'b', 'A'];
      let dirs = [''];
      for (let depth = 0; depth < 3; depth++) {
        dirs = dirs.flatMap(dir => segments.map(s => `${dir}/${s}`));
        dirs.forEach(dir => {
          workspace.set(createTestNote({ uri: `${dir}/README.md` }));
          workspace.set(createTestNote({ uri: `${dir}/readme.md` }));
        });
      }
      const uris = workspace.list().map(r => r.uri);

      expect(workspace.getIdentifiers(uris)).toEqual(
        uris.map(uri => workspace.getIdentifier(uri))
      );
    });
  });
});

describe('find in multi-root workspaces', () => {
  it('should find a resource that lives in root[1] when not found in root[0]', () => {
    const ws = new FoamWorkspace([
      URI.file('/workspace1'),
      URI.file('/workspace2'),
    ]);
    const note = createTestNote({ uri: '/workspace2/shared/file.md' });
    ws.set(note);

    const found = ws.find('/shared/file.md');
    expect(found).not.toBeNull();
    expect(found.uri.path).toBe('/workspace2/shared/file.md');
  });

  it('should find root[0] resource first when the same relative path exists in both roots', () => {
    const ws = new FoamWorkspace([
      URI.file('/workspace1'),
      URI.file('/workspace2'),
    ]);
    const noteA = createTestNote({ uri: '/workspace1/shared/file.md' });
    const noteB = createTestNote({ uri: '/workspace2/shared/file.md' });
    ws.set(noteA).set(noteB);

    const found = ws.find('/shared/file.md');
    expect(found).not.toBeNull();
    expect(found.uri.path).toBe('/workspace1/shared/file.md');
  });

  it('should find via workspace-relative path in a 3-root workspace when resource is in root[2]', () => {
    const ws = new FoamWorkspace([
      URI.file('/workspace1'),
      URI.file('/workspace2'),
      URI.file('/workspace3'),
    ]);
    const note = createTestNote({ uri: '/workspace3/notes/file.md' });
    ws.set(note);

    const found = ws.find('/notes/file.md');
    expect(found).not.toBeNull();
    expect(found.uri.path).toBe('/workspace3/notes/file.md');
  });
});

describe('resolveUri', () => {
  const root = URI.file('/workspace');

  it('should return an already-absolute path under the root as-is (case 1)', () => {
    const ws = new FoamWorkspace([root]);
    const result = ws.resolveUri('/workspace/journal/file.md');
    expect(result.path).toBe('/workspace/journal/file.md');
  });

  it('should resolve a workspace-relative absolute path under the root (case 2)', () => {
    const ws = new FoamWorkspace([root]);
    const result = ws.resolveUri('/journal/file.md');
    expect(result.path).toBe('/workspace/journal/file.md');
  });

  it('should resolve a relative path against roots[0] when no relativeTo is given (case 3)', () => {
    const ws = new FoamWorkspace([root]);
    const result = ws.resolveUri('journal/file.md');
    expect(result.path).toBe('/workspace/journal/file.md');
  });

  it('should resolve a relative path against relativeTo when provided (case 3)', () => {
    const ws = new FoamWorkspace([root]);
    const base = URI.file('/workspace/subdir/note.md');
    const result = ws.resolveUri('../other/file.md', base);
    expect(result.path).toBe('/workspace/other/file.md');
  });

  it('throws on absolute path when roots is empty and no relativeTo is given', () => {
    const ws = new FoamWorkspace([]);
    expect(() => ws.resolveUri('/some/absolute/file.md')).toThrow(
      /workspace roots/
    );
  });

  it('falls back to relativeTo for absolute path when roots is empty', () => {
    const ws = new FoamWorkspace([]);
    const vfsBase = new URI({
      scheme: 'vscode-vfs',
      authority: 'github',
      path: '/elsewhere/note.md',
    });

    const fromVfs = ws.resolveUri('/some/absolute/file.md', vfsBase);
    expect(fromVfs.path).toBe('/some/absolute/file.md');
    expect(fromVfs.scheme).toBe('vscode-vfs');
    expect(fromVfs.authority).toBe('github');

    const memfsBase = new URI({
      scheme: 'memfs',
      authority: 'sandbox',
      path: '/other/note.md',
    });

    const fromMemfs = ws.resolveUri('/some/absolute/file.md', memfsBase);
    expect(fromMemfs.path).toBe('/some/absolute/file.md');
    expect(fromMemfs.scheme).toBe('memfs');
    expect(fromMemfs.authority).toBe('sandbox');
  });

  it('should handle the root path itself as under-root (case 1)', () => {
    const ws = new FoamWorkspace([root]);
    const result = ws.resolveUri('/workspace');
    expect(result.path).toBe('/workspace');
  });

  it('should use first root when multiple roots exist and path is workspace-relative (case 2)', () => {
    const root2 = URI.file('/other-root');
    const ws = new FoamWorkspace([root, root2]);
    const result = ws.resolveUri('/journal/file.md');
    expect(result.path).toBe('/workspace/journal/file.md');
  });

  it('should detect a path already under root[1] as under-root and return it as-is', () => {
    const root2 = URI.file('/workspace2');
    const ws = new FoamWorkspace([root, root2]);
    const result = ws.resolveUri('/workspace2/shared/file.md');
    // Must NOT become '/workspace/workspace2/shared/file.md'
    expect(result.path).toBe('/workspace2/shared/file.md');
  });

  describe('Windows drive paths', () => {
    it('should recognize a backslash drive path already under the root as-is (case 1)', () => {
      const winRoot = URI.file('C:\\workspace');
      const ws = new FoamWorkspace([winRoot]);
      // Raw backslash path: must be normalized before comparison, not doubled
      const result = ws.resolveUri('C:\\workspace\\journal\\file.md');
      expect(result.path).toBe('/C:/workspace/journal/file.md');
    });

    it('should not double a forward-slash drive path already under the root (case 1)', () => {
      const winRoot = URI.file('C:\\workspace');
      const ws = new FoamWorkspace([winRoot]);
      const result = ws.resolveUri('/C:/workspace/journal/file.md');
      expect(result.path).toBe('/C:/workspace/journal/file.md');
    });
  });
});

describe('resolveNoteUri', () => {
  const project = URI.file('/work/my-project');
  const notes = URI.file('/home/me/notes');

  it('resolves a leading-slash path into the root named by its first segment (#1711)', () => {
    const ws = new FoamWorkspace([project, notes]);
    expect(ws.resolveNoteUri('/notes/inbox/idea.md').path).toBe(
      '/home/me/notes/inbox/idea.md'
    );
  });

  it('matches the first root by name too', () => {
    const ws = new FoamWorkspace([project, notes]);
    expect(ws.resolveNoteUri('/my-project/idea.md').path).toBe(
      '/work/my-project/idea.md'
    );
  });

  it('resolves a leading-slash path that names no root from the first root', () => {
    const ws = new FoamWorkspace([project, notes]);
    expect(ws.resolveNoteUri('/journal/idea.md').path).toBe(
      '/work/my-project/journal/idea.md'
    );
  });

  it('keeps a path that is already under a root as is', () => {
    const ws = new FoamWorkspace([project, notes]);
    expect(ws.resolveNoteUri('/home/me/notes/idea.md').path).toBe(
      '/home/me/notes/idea.md'
    );
  });

  it("matches the root's own name in a single-root workspace too, so the same template works either way", () => {
    const ws = new FoamWorkspace([notes]);
    expect(ws.resolveNoteUri('/notes/idea.md').path).toBe(
      '/home/me/notes/idea.md'
    );
  });

  it('prefers the named root over a same-named subfolder of the first root', () => {
    const ws = new FoamWorkspace([project, notes]);
    // `/work/my-project/notes/` may exist: the root named `notes` still wins
    expect(ws.resolveNoteUri('/notes/idea.md').path).toBe(
      '/home/me/notes/idea.md'
    );
  });

  it('does not turn a bare folder name into the root folder itself', () => {
    const ws = new FoamWorkspace([project, notes]);
    expect(ws.resolveNoteUri('/notes').path).toBe('/work/my-project/notes');
  });

  it('leaves resolveUri, used for links, unchanged', () => {
    const ws = new FoamWorkspace([project, notes]);
    expect(ws.resolveUri('/notes/inbox/idea.md').path).toBe(
      '/work/my-project/notes/inbox/idea.md'
    );
  });
});

describe('find with workspace-relative absolute paths', () => {
  it('should find a resource stored at a real absolute path via a workspace-relative path', () => {
    const root = URI.file('/workspace');
    const ws = new FoamWorkspace([root]);
    const note = createTestNote({ uri: '/workspace/journal/file.md' });
    ws.set(note);

    // workspace-relative absolute path → should resolve to /workspace/journal/file.md
    const found = ws.find('/journal/file.md');
    expect(found).not.toBeNull();
    expect(found.uri.path).toBe('/workspace/journal/file.md');
  });

  it('should find with .md extension appended to workspace-relative path', () => {
    const root = URI.file('/workspace');
    const ws = new FoamWorkspace([root]);
    const note = createTestNote({ uri: '/workspace/journal/file.md' });
    ws.set(note);

    const found = ws.find('/journal/file');
    expect(found).not.toBeNull();
    expect(found.uri.path).toBe('/workspace/journal/file.md');
  });

  it('should still find an already-absolute filesystem path directly', () => {
    const root = URI.file('/workspace');
    const ws = new FoamWorkspace([root]);
    const note = createTestNote({ uri: '/workspace/journal/file.md' });
    ws.set(note);

    const found = ws.find('/workspace/journal/file.md');
    expect(found).not.toBeNull();
    expect(found.uri.path).toBe('/workspace/journal/file.md');
  });
});

describe('Directory index', () => {
  it('should resolve a directory to its index file', () => {
    const ws = createTestWorkspace();
    const index = createTestNote({ uri: '/foo/bar/index.md' });
    ws.set(index);
    expect(ws.findByDirectory('/foo/bar')).toEqual(index);
  });

  it('should resolve a directory to its README file', () => {
    const ws = createTestWorkspace();
    const readme = createTestNote({ uri: '/foo/bar/README.md' });
    ws.set(readme);
    expect(ws.findByDirectory('/foo/bar')).toEqual(readme);
  });

  it('should prefer index over README regardless of insertion order - index first', () => {
    const ws = createTestWorkspace();
    const index = createTestNote({ uri: '/foo/bar/index.md' });
    const readme = createTestNote({ uri: '/foo/bar/README.md' });
    ws.set(index).set(readme);
    expect(ws.findByDirectory('/foo/bar')).toEqual(index);
  });

  it('should prefer index over README regardless of insertion order - README first', () => {
    const ws = createTestWorkspace();
    const index = createTestNote({ uri: '/foo/bar/index.md' });
    const readme = createTestNote({ uri: '/foo/bar/README.md' });
    ws.set(readme).set(index);
    expect(ws.findByDirectory('/foo/bar')).toEqual(index);
  });

  it('should promote README when index is deleted', () => {
    const ws = createTestWorkspace();
    const index = createTestNote({ uri: '/foo/bar/index.md' });
    const readme = createTestNote({ uri: '/foo/bar/README.md' });
    ws.set(index).set(readme);
    expect(ws.findByDirectory('/foo/bar')).toEqual(index);
    ws.delete(index.uri);
    expect(ws.findByDirectory('/foo/bar')).toEqual(readme);
  });

  it('should return null when the only index file is deleted', () => {
    const ws = createTestWorkspace();
    const index = createTestNote({ uri: '/foo/bar/index.md' });
    ws.set(index);
    expect(ws.findByDirectory('/foo/bar')).toEqual(index);
    ws.delete(index.uri);
    expect(ws.findByDirectory('/foo/bar')).toBeNull();
  });

  it('should return null for a directory with no index files', () => {
    const ws = createTestWorkspace();
    ws.set(createTestNote({ uri: '/foo/bar/page.md' }));
    expect(ws.findByDirectory('/foo/bar')).toBeNull();
  });

  it('should not treat regular files as index files', () => {
    const ws = createTestWorkspace();
    ws.set(createTestNote({ uri: '/foo/bar/page.md' }));
    ws.set(createTestNote({ uri: '/foo/bar/notes.md' }));
    expect(ws.findByDirectory('/foo/bar')).toBeNull();
  });

  it('should not register non-note resources (attachments, images) as directory index', () => {
    const ws = createTestWorkspace();
    ws.set(createTestNote({ uri: '/foo/bar/index.png', type: 'image' }));
    ws.set(createTestNote({ uri: '/foo/bar/README.pdf', type: 'attachment' }));
    expect(ws.findByDirectory('/foo/bar')).toBeNull();
  });

  it('should track index files independently per directory', () => {
    const ws = createTestWorkspace();
    const indexA = createTestNote({ uri: '/foo/bar/index.md' });
    const indexB = createTestNote({ uri: '/foo/baz/index.md' });
    ws.set(indexA).set(indexB);
    expect(ws.findByDirectory('/foo/bar')).toEqual(indexA);
    expect(ws.findByDirectory('/foo/baz')).toEqual(indexB);
  });

  it('should clear directory index on workspace clear', () => {
    const ws = createTestWorkspace();
    ws.set(createTestNote({ uri: '/foo/bar/index.md' }));
    ws.clear();
    expect(ws.findByDirectory('/foo/bar')).toBeNull();
  });

  describe('getDirectoryIdentifier', () => {
    it('should return null for a non-index file', () => {
      const ws = createTestWorkspace();
      const note = createTestNote({ uri: '/foo/bar/page.md' });
      ws.set(note);
      expect(ws.getDirectoryIdentifier(note.uri)).toBeNull();
    });

    it('should return the directory name when unambiguous', () => {
      const ws = createTestWorkspace();
      const index = createTestNote({ uri: '/foo/bar/index.md' });
      ws.set(index);
      expect(ws.getDirectoryIdentifier(index.uri)).toBe('bar');
    });

    it('should return a more specific path when directory name is ambiguous', () => {
      const ws = createTestWorkspace();
      const fooIndex = createTestNote({ uri: '/foo/bar/index.md' });
      const zooIndex = createTestNote({ uri: '/zoo/bar/index.md' });
      ws.set(fooIndex).set(zooIndex);
      expect(ws.getDirectoryIdentifier(fooIndex.uri)).toBe('foo/bar');
      expect(ws.getDirectoryIdentifier(zooIndex.uri)).toBe('zoo/bar');
    });

    it('should return null for a README.md when index.md owns the directory', () => {
      const ws = createTestWorkspace();
      const index = createTestNote({ uri: '/foo/bar/index.md' });
      const readme = createTestNote({ uri: '/foo/bar/README.md' });
      ws.set(index).set(readme);
      expect(ws.getDirectoryIdentifier(readme.uri)).toBeNull();
      expect(ws.getDirectoryIdentifier(index.uri)).toBe('bar');
    });
  });
});

describe('Workspace lifecycle', () => {
  it('disposes registered providers when the workspace is disposed', () => {
    const ws = new FoamWorkspace();
    let disposed = false;
    ws.registerProvider({
      supports: () => false,
      readAsMarkdown: async () => null,
      fetch: async () => null,
      resolveLink: () => {
        throw new Error('not used');
      },
      dispose: () => {
        disposed = true;
      },
    });

    ws.dispose();

    expect(disposed).toBe(true);
  });
});

describe('Case-variant filenames in the same directory (case-sensitive filesystems)', () => {
  it('stores files differing only by case as distinct resources', () => {
    const ws = createTestWorkspace();
    ws.set(createTestNote({ uri: '/a/Note.md' }));
    ws.set(createTestNote({ uri: '/a/note.md' }));

    expect(
      ws
        .list()
        .map(r => r.uri.path)
        .sort()
    ).toEqual(['/a/Note.md', '/a/note.md']);
  });

  it('fires onDidAdd, not onDidUpdate, when adding a case-variant sibling', () => {
    const ws = createTestWorkspace();
    ws.set(createTestNote({ uri: '/a/note.md' }));

    let added = 0;
    let updated = 0;
    ws.onDidAdd(() => added++);
    ws.onDidUpdate(() => updated++);

    ws.set(createTestNote({ uri: '/a/Note.md' }));

    expect(added).toEqual(1);
    expect(updated).toEqual(0);
  });

  it('finds each case variant by its exact URI', () => {
    const ws = createTestWorkspace();
    ws.set(createTestNote({ uri: '/a/Note.md', title: 'Upper' }));
    ws.set(createTestNote({ uri: '/a/note.md', title: 'Lower' }));

    expect(ws.find(URI.file('/a/Note.md')).title).toEqual('Upper');
    expect(ws.find(URI.file('/a/note.md')).title).toEqual('Lower');
  });

  it('deletes only the exact-case match when variants coexist', () => {
    const ws = createTestWorkspace();
    ws.set(createTestNote({ uri: '/a/Note.md' }));
    ws.set(createTestNote({ uri: '/a/note.md' }));

    const deleted = ws.delete(URI.file('/a/note.md'));

    expect(deleted.uri.path).toEqual('/a/note.md');
    expect(ws.list().map(r => r.uri.path)).toEqual(['/a/Note.md']);
  });

  it('still finds a resource via a case-insensitive reference when unambiguous', () => {
    const ws = createTestWorkspace();
    ws.set(createTestNote({ uri: '/a/page.md' }));

    expect(ws.find(URI.file('/a/PAGE.md')).uri.path).toEqual('/a/page.md');
  });

  it('lists both case variants under the shared identifier', () => {
    const ws = createTestWorkspace();
    ws.set(createTestNote({ uri: '/a/Note.md' }));
    ws.set(createTestNote({ uri: '/a/note.md' }));

    // The exact-case filter then narrows to the exact basename
    expect(ws.listByIdentifier('note').map(r => r.uri.path)).toEqual([
      '/a/note.md',
    ]);
    expect(ws.listByIdentifier('Note').map(r => r.uri.path)).toEqual([
      '/a/Note.md',
    ]);
  });
});

// The same text can be stored composed (NFC: `é` is U+00E9) or decomposed
// (NFD: `e` followed by U+0301). macOS tools often write file names
// decomposed, while keyboards type composed text. Known failures are
// marked `it.fails`: Foam compares identifiers without normalizing them.
describe('Composed (NFC) and decomposed (NFD) spellings', () => {
  const composed = 'café';
  const decomposed = 'café';

  it.fails(
    'resolves a composed wikilink to a note whose file name is decomposed',
    () => {
      const ws = createTestWorkspace();
      const target = createTestNote({ uri: `/${decomposed}.md` });
      const source = createNoteFromMarkdown('/source.md', `[[${composed}]]`);
      ws.set(target).set(source);

      expect(ws.resolveLink(source, source.links[0])).toEqual(target.uri);
    }
  );

  it.fails(
    'resolves a decomposed wikilink to a note whose file name is composed',
    () => {
      const ws = createTestWorkspace();
      const target = createTestNote({ uri: `/${composed}.md` });
      const source = createNoteFromMarkdown('/source.md', `[[${decomposed}]]`);
      ws.set(target).set(source);

      expect(ws.resolveLink(source, source.links[0])).toEqual(target.uri);
    }
  );

  it.fails(
    'resolves a composed markdown link to a file whose name is decomposed',
    () => {
      const ws = createTestWorkspace();
      const target = createTestNote({ uri: `/${decomposed}.md` });
      const source = createNoteFromMarkdown(
        '/source.md',
        `[Café](${composed}.md)`
      );
      ws.set(target).set(source);

      expect(ws.resolveLink(source, source.links[0])).toEqual(target.uri);
    }
  );

  it.fails('finds a note by an identifier spelled the other way', () => {
    const ws = createTestWorkspace();
    const target = createTestNote({ uri: `/notes/${decomposed}.md` });
    ws.set(target);

    expect(ws.find(composed)?.uri).toEqual(target.uri);
    expect(ws.find(`notes/${composed}`)?.uri).toEqual(target.uri);
  });

  it.fails('tells apart notes whose names differ only in normalization', () => {
    const ws = createTestWorkspace();
    const first = createTestNote({ uri: `/a/${composed}.md` });
    const second = createTestNote({ uri: `/b/${decomposed}.md` });
    ws.set(first).set(second);

    expect(ws.getIdentifier(first.uri)).toEqual(`a/${composed}`);
    expect(ws.getIdentifier(second.uri)).toEqual(`b/${decomposed}`);
  });
});

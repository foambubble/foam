import { Logger } from '../utils/log';
import { asAbsoluteUri, URI } from './uri';

Logger.setLevel('error');

describe('Foam URI', () => {
  describe('URI parsing', () => {
    const base = URI.file('/path/to/file.md');
    test.each([
      ['https://www.google.com', URI.parse('https://www.google.com', 'file')],
      ['/path/to/a/file.md', URI.parse('file:///path/to/a/file.md', 'file')],
      [
        '../relative/file.md',
        URI.parse('file:///path/relative/file.md', 'file'),
      ],
      ['#section', base.with({ fragment: 'section' })],
      [
        '../relative/file.md#section',
        URI.parse('file:///path/relative/file.md#section', 'file'),
      ],
    ])('URI Parsing (%s)', (input, exp) => {
      const result = base.resolve(input);
      expect(result.scheme).toEqual(exp.scheme);
      expect(result.authority).toEqual(exp.authority);
      expect(result.path).toEqual(exp.path);
      expect(result.query).toEqual(exp.query);
      expect(result.fragment).toEqual(exp.fragment);
    });

    it('normalizes the Windows drive letter to upper case', () => {
      const upperCase = URI.parse('file:///C:/this/is/a/Path', 'file');
      const lowerCase = URI.parse('file:///c:/this/is/a/Path', 'file');
      expect(upperCase.path).toEqual('/C:/this/is/a/Path');
      expect(lowerCase.path).toEqual('/C:/this/is/a/Path');
      expect(upperCase.toFsPath()).toEqual('C:\\this\\is\\a\\Path');
      expect(lowerCase.toFsPath()).toEqual('C:\\this\\is\\a\\Path');
    });

    it('keeps a UNC path through URI.file and toFsPath', () => {
      const uri = URI.file('\\\\server\\share\\notes\\file.md');
      expect(uri.authority).toEqual('server');
      expect(uri.path).toEqual('/share/notes/file.md');
      expect(uri.toFsPath()).toEqual('\\\\server\\share\\notes\\file.md');
    });

    it('consistently parses file paths', () => {
      const win1 = URI.file('c:\\this\\is\\a\\path');
      const win2 = URI.parse('c:\\this\\is\\a\\path', 'file');
      expect(win1).toEqual(win2);

      const unix1 = URI.file('/this/is/a/path');
      const unix2 = URI.parse('/this/is/a/path', 'file');
      expect(unix1).toEqual(unix2);
    });

    it('correctly parses file paths', () => {
      const winUri = URI.file('c:\\this\\is\\a\\path');
      const unixUri = URI.file('/this/is/a/path');
      expect(winUri).toEqual(
        new URI({
          scheme: 'file',
          path: '/C:/this/is/a/path',
        })
      );
      expect(unixUri).toEqual(
        new URI({
          scheme: 'file',
          path: '/this/is/a/path',
        })
      );
    });
  });

  it('resolves a URI-like object that is not an instance of URI', () => {
    const prototype = Object.create(Object.getPrototypeOf(URI.prototype));
    Object.defineProperties(
      prototype,
      Object.getOwnPropertyDescriptors(URI.prototype)
    );
    const uriLike = Object.assign(
      Object.create(prototype),
      new URI({ scheme: 'file', path: 'relative/note.md' })
    ) as URI;
    expect(uriLike instanceof URI).toBeFalsy();

    expect(URI.file('/my/file.md').resolve(uriLike)).toEqual(
      URI.file('/my/relative/note.md')
    );
  });

  it('uses the scheme of a URI-like object given as default scheme', () => {
    const uriLike = { ...URI.file('/my/file.md') } as URI;
    expect(URI.parse('/my/note.md', uriLike).scheme).toEqual('file');
  });

  it('supports computing relative paths', () => {
    expect(URI.file('/my/file.md').resolve('../hello.md')).toEqual(
      URI.file('/hello.md')
    );
    expect(URI.file('/my/file.md').resolve('../hello')).toEqual(
      URI.file('/hello.md')
    );
    expect(URI.file('/my/file.markdown').resolve('../hello')).toEqual(
      URI.file('/hello.markdown')
    );
    expect(
      URI.file('/path/to/a/note.md').resolve('../another-note.md')
    ).toEqual(URI.file('/path/to/another-note.md'));
    expect(
      URI.file('/path/to/a/note.md').relativeTo(
        URI.file('/path/to/another/note.md').getDirectory()
      )
    ).toEqual(URI.file('../a/note.md'));
  });
});

describe('URI withName', () => {
  it('should rename the file, keeping its folder and extension', () => {
    expect(URI.file('/path/to/note.md').withName('renamed')).toEqual(
      URI.file('/path/to/renamed.md')
    );
  });

  it('should keep an extension that is not markdown', () => {
    expect(URI.file('/path/to/diagram.excalidraw').withName('chart')).toEqual(
      URI.file('/path/to/chart.excalidraw')
    );
  });

  it('should rename a file that has no extension', () => {
    expect(URI.file('/path/to/LICENSE').withName('COPYING')).toEqual(
      URI.file('/path/to/COPYING')
    );
  });
});

describe('asAbsoluteUri', () => {
  it('should throw if no workspace folder is found', () => {
    expect(() => asAbsoluteUri(URI.file('relative/path'), [])).toThrow();
  });
  it('should return the given URI if already absolute', () => {
    const uri = URI.file('/absolute/path');
    expect(asAbsoluteUri(uri, [URI.file('/base')])).toEqual(uri);
  });
  describe('with relative URI', () => {
    it('should return a URI relative if the given URI is relative and there is only one workspace folder', () => {
      const uri = URI.file('relative/path');
      const workspaceFolder = URI.file('/workspace/folder');
      expect(asAbsoluteUri(uri, [workspaceFolder])).toEqual(
        workspaceFolder.joinPath(uri.path)
      );
    });
    it('should match the first folder with the same name as the first part of the URI', () => {
      const uri = URI.file('folder2/file');
      const workspaceFolder1 = URI.file('/absolute/path/folder1');
      const workspaceFolder2 = URI.file('/absolute/path/folder2');
      expect(asAbsoluteUri(uri, [workspaceFolder1, workspaceFolder2])).toEqual(
        workspaceFolder2.joinPath('file')
      );
    });
  });
  it('resolves an empty path to the first folder instead of throwing', () => {
    const workspaceFolder = URI.file('/workspace/folder');
    expect(asAbsoluteUri('', [workspaceFolder]).path).toBe('/workspace/folder');
  });
  it('does not resolve a bare folder name to that folder itself', () => {
    const workspaceFolder1 = URI.file('/absolute/path/folder1');
    const workspaceFolder2 = URI.file('/absolute/path/folder2');
    expect(
      asAbsoluteUri('folder2', [workspaceFolder1, workspaceFolder2]).path
    ).toBe('/absolute/path/folder1/folder2');
  });
  it('matches folder names only in a multi-root workspace', () => {
    const workspaceFolder = URI.file('/absolute/path/folder');
    expect(asAbsoluteUri('folder/file', [workspaceFolder]).path).toBe(
      '/absolute/path/folder/folder/file'
    );
  });
  it('should use the first folder if no matching folder is found', () => {
    const uri = URI.file('folder3/file');
    const workspaceFolder1 = URI.file('/absolute/path/folder1');
    const workspaceFolder2 = URI.file('/absolute/path/folder2');
    expect(asAbsoluteUri(uri, [workspaceFolder1, workspaceFolder2])).toEqual(
      workspaceFolder1.joinPath(uri.path)
    );
  });
  it('should use the first matching folder', () => {
    const uri = URI.file('folder/file');
    const workspaceFolder1 = URI.file('/absolute/path1');
    const workspaceFolder2 = URI.file('/absolute/path2/folder');
    const workspaceFolder3 = URI.file('/absolute/path3/folder');
    expect(
      asAbsoluteUri(uri, [workspaceFolder1, workspaceFolder2, workspaceFolder3])
    ).toEqual(workspaceFolder2.joinPath('file'));
  });

  it('should accept a URI-like object that is not an instance of URI', () => {
    const uri = URI.file('/absolute/path');
    const uriLike = { ...uri } as URI;
    expect(asAbsoluteUri(uriLike, [URI.file('/base')])).toEqual(uri);
  });

  it('should resolve a relative URI-like object', () => {
    const workspaceFolder = URI.file('/workspace/folder');
    const uriLike = { ...URI.file('relative/path') } as URI;
    expect(asAbsoluteUri(uriLike, [workspaceFolder])).toEqual(
      workspaceFolder.joinPath('relative/path')
    );
  });

  it('should return absolute path as-is via forPath when path does not start from base folder', () => {
    // Documents the INTENTIONAL behavior after forceSubfolder removal:
    // An absolute path like '/journal/file.md' that does NOT start with the
    // workspace root path is returned as-is (not joined under the workspace root).
    const result = asAbsoluteUri(URI.file('/journal/file.md'), [
      URI.file('/workspace'),
    ]);
    expect(result.path).toBe('/journal/file.md');
    expect(result.scheme).toBe('file');
  });

  describe('toJSON / fromJSON', () => {
    it('round-trips all components through toJSON/fromJSON', () => {
      const uri = URI.parse('https://user@host:1/a/b?x=1#frag', 'file');
      const restored = URI.fromJSON(uri.toJSON());
      expect(restored).toBeInstanceOf(URI);
      expect(restored.isEqual(uri)).toBe(true);
    });

    it('round-trips a placeholder uri', () => {
      const uri = URI.placeholder('ghost note');
      const restored = URI.fromJSON(uri.toJSON());
      expect(restored.scheme).toBe('placeholder');
      expect(restored.isEqual(uri)).toBe(true);
    });

    it('is used automatically by JSON.stringify', () => {
      const uri = URI.file('/a/b.md').with({ fragment: 'sec' });
      const restored = URI.fromJSON(JSON.parse(JSON.stringify(uri)));
      expect(restored.isEqual(uri)).toBe(true);
    });
  });
});

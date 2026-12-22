import { GlobMatcher, PlaceholderMatcher } from './glob-matcher';
import { URI } from '../model/uri';

const root = URI.file('/workspace');

describe('GlobMatcher', () => {
  it('includes files matching the include globs', () => {
    const matcher = new GlobMatcher([
      { uri: root, include: ['**/*'], exclude: [] },
    ]);

    expect(matcher.isMatch(root.joinPath('notes/a.md'))).toBeTruthy();
    expect(matcher.isMatch(root.joinPath('deeply/nested/a.md'))).toBeTruthy();
  });

  it('rejects files that match an exclude glob', () => {
    const matcher = new GlobMatcher([
      { uri: root, include: ['**/*'], exclude: ['**/node_modules/**/*'] },
    ]);

    expect(matcher.isMatch(root.joinPath('notes/a.md'))).toBeTruthy();
    expect(matcher.isMatch(root.joinPath('node_modules/pkg/a.md'))).toBeFalsy();
  });

  it('rejects files that match no include glob', () => {
    const matcher = new GlobMatcher([
      { uri: root, include: ['notes/**'], exclude: [] },
    ]);

    expect(matcher.isMatch(root.joinPath('notes/a.md'))).toBeTruthy();
    expect(matcher.isMatch(root.joinPath('other/a.md'))).toBeFalsy();
  });

  it('matches nothing in a root that has no include globs', () => {
    const matcher = new GlobMatcher([{ uri: root, include: [], exclude: [] }]);

    expect(matcher.isMatch(root.joinPath('notes/a.md'))).toBeFalsy();
  });

  /**
   * VS Code's `findFiles` returns files inside dot-directories, which is why
   * Foam has to exclude `**\/.foam/**` explicitly. A matcher that silently
   * dropped them would remove e.g. `.github/notes.md` from the index.
   */
  it('includes files inside dot-directories, as findFiles does', () => {
    const matcher = new GlobMatcher([
      { uri: root, include: ['**/*'], exclude: [] },
    ]);

    expect(matcher.isMatch(root.joinPath('.github/notes.md'))).toBeTruthy();
    expect(matcher.isMatch(root.joinPath('notes/.hidden.md'))).toBeTruthy();
  });

  it('excludes the .foam directory while keeping the rest of the workspace', () => {
    const matcher = new GlobMatcher([
      { uri: root, include: ['**/*'], exclude: ['**/.foam/**'] },
    ]);

    expect(matcher.isMatch(root.joinPath('.foam/templates/t.md'))).toBeFalsy();
    expect(matcher.isMatch(root.joinPath('notes/a.md'))).toBeTruthy();
  });

  /**
   * `findFiles` follows the filesystem, so on Windows and default macOS an
   * exclude of `**\/Archive/**` also excludes a folder named `archive`.
   */
  it('matches case-insensitively', () => {
    const matcher = new GlobMatcher([
      { uri: root, include: ['**/*.md'], exclude: ['**/archive/**'] },
    ]);

    expect(matcher.isMatch(root.joinPath('Notes/A.MD'))).toBeTruthy();
    expect(matcher.isMatch(root.joinPath('docs/Archive/x.md'))).toBeFalsy();
  });

  /**
   * VS Code's own `files.exclude` names folders bare (`**\/node_modules`), and
   * its search skips everything inside a folder an exclude matches.
   */
  it('excludes everything under a folder an exclude glob names', () => {
    const matcher = new GlobMatcher([
      { uri: root, include: ['**/*'], exclude: ['**/archive'] },
    ]);

    expect(matcher.isMatch(root.joinPath('archive/a.md'))).toBeFalsy();
    expect(
      matcher.isMatch(root.joinPath('notes/Archive/old/b.md'))
    ).toBeFalsy();
    expect(matcher.isMatch(root.joinPath('archived/a.md'))).toBeTruthy();
    expect(matcher.isMatch(root.joinPath('notes/archive.md'))).toBeTruthy();
  });

  it('excludes only the files a file glob names', () => {
    const matcher = new GlobMatcher([
      { uri: root, include: ['**/*'], exclude: ['**/*.tmp'] },
    ]);

    expect(matcher.isMatch(root.joinPath('notes/a.tmp'))).toBeFalsy();
    expect(matcher.isMatch(root.joinPath('notes/a.md'))).toBeTruthy();
    expect(matcher.isMatch(root.joinPath('notes/a.tmpl'))).toBeTruthy();
    expect(matcher.isMatch(root.joinPath('tmp/a.md'))).toBeTruthy();
  });

  /** A file glob matches a folder of that name too, and VS Code skips it. */
  it('excludes everything under a folder whose name matches a file glob', () => {
    const matcher = new GlobMatcher([
      { uri: root, include: ['**/*'], exclude: ['**/*.tmp'] },
    ]);

    expect(matcher.isMatch(root.joinPath('notes/x.tmp/a.md'))).toBeFalsy();
  });

  it('supports brace alternates in globs', () => {
    const matcher = new GlobMatcher([
      { uri: root, include: ['**/*.{md,markdown}'], exclude: [] },
    ]);

    expect(matcher.isMatch(root.joinPath('a.md'))).toBeTruthy();
    expect(matcher.isMatch(root.joinPath('a.markdown'))).toBeTruthy();
    expect(matcher.isMatch(root.joinPath('a.txt'))).toBeFalsy();
  });

  it('applies each root its own include and exclude globs', () => {
    const notesRoot = URI.file('/notes-root');
    const docsRoot = URI.file('/docs-root');
    const matcher = new GlobMatcher([
      { uri: notesRoot, include: ['**/*'], exclude: ['**/private/**'] },
      { uri: docsRoot, include: ['published/**'], exclude: [] },
    ]);

    expect(matcher.isMatch(notesRoot.joinPath('a.md'))).toBeTruthy();
    expect(matcher.isMatch(notesRoot.joinPath('private/a.md'))).toBeFalsy();
    expect(matcher.isMatch(docsRoot.joinPath('published/a.md'))).toBeTruthy();
    expect(matcher.isMatch(docsRoot.joinPath('draft/a.md'))).toBeFalsy();
    // notes-root's permissive include must not leak into docs-root
    expect(matcher.isMatch(docsRoot.joinPath('a.md'))).toBeFalsy();
  });

  it('rejects a uri that belongs to no root', () => {
    const matcher = new GlobMatcher([
      { uri: root, include: ['**/*'], exclude: [] },
    ]);

    expect(matcher.isMatch(URI.file('/elsewhere/a.md'))).toBeFalsy();
  });

  it('does not treat a sibling root sharing a name prefix as a match', () => {
    const matcher = new GlobMatcher([
      { uri: URI.file('/notes'), include: ['**/*'], exclude: [] },
    ]);

    expect(matcher.isMatch(URI.file('/notes-backup/a.md'))).toBeFalsy();
  });

  it('filters a list of uris down to the matching ones', () => {
    const matcher = new GlobMatcher([
      { uri: root, include: ['**/*'], exclude: ['**/.foam/**'] },
    ]);

    const matched = matcher.match([
      root.joinPath('a.md'),
      root.joinPath('.foam/templates/t.md'),
      root.joinPath('b.md'),
    ]);

    expect(matched.map(u => u.path)).toEqual([
      '/workspace/a.md',
      '/workspace/b.md',
    ]);
  });

  it('answers without a refresh, because it holds no file list', async () => {
    const matcher = new GlobMatcher([
      { uri: root, include: ['**/*'], exclude: [] },
    ]);

    // A path that has never been listed still matches: there is no snapshot to
    // go stale. This is what makes it safe to check a file that was just moved.
    expect(matcher.isMatch(root.joinPath('brand/new/note.md'))).toBeTruthy();
    await matcher.refresh();
    expect(matcher.isMatch(root.joinPath('brand/new/note.md'))).toBeTruthy();
  });
});

describe('GlobMatcher with .gitignore files', () => {
  it("leaves out what a root's .gitignore ignores, and only in that root", () => {
    const first = URI.file('/first');
    const second = URI.file('/second');
    const matcher = new GlobMatcher([
      {
        uri: first,
        include: ['**/*'],
        exclude: [],
        gitignore: [
          { uri: first.joinPath('.gitignore'), content: 'archive/\n' },
        ],
      },
      { uri: second, include: ['**/*'], exclude: [] },
    ]);

    expect(matcher.isMatch(first.joinPath('archive/a.md'))).toBe(false);
    expect(matcher.isMatch(first.joinPath('notes/a.md'))).toBe(true);
    expect(matcher.isMatch(second.joinPath('archive/a.md'))).toBe(true);
  });

  it('leaves out a gitignored file that the include globs include', () => {
    const matcher = new GlobMatcher([
      {
        uri: root,
        include: ['notes/**'],
        exclude: [],
        gitignore: [
          { uri: root.joinPath('.gitignore'), content: 'draft.md\n' },
        ],
      },
    ]);

    expect(matcher.isMatch(root.joinPath('notes/draft.md'))).toBe(false);
    expect(matcher.isMatch(root.joinPath('notes/a.md'))).toBe(true);
  });

  it('keeps applying the include and exclude globs to files .gitignore does not ignore', () => {
    const matcher = new GlobMatcher([
      {
        uri: root,
        include: ['notes/**'],
        exclude: ['**/private/**'],
        gitignore: [{ uri: root.joinPath('.gitignore'), content: 'build/\n' }],
      },
    ]);

    expect(matcher.isMatch(root.joinPath('notes/private/a.md'))).toBe(false);
    expect(matcher.isMatch(root.joinPath('other/a.md'))).toBe(false);
  });

  it('does not let a ! pattern bring back a file the exclude or include globs leave out', () => {
    const matcher = new GlobMatcher([
      {
        uri: root,
        include: ['notes/**'],
        exclude: ['**/private/**'],
        gitignore: [
          {
            uri: root.joinPath('.gitignore'),
            content: '!notes/private/a.md\n!other/a.md\n',
          },
        ],
      },
    ]);

    expect(matcher.isMatch(root.joinPath('notes/private/a.md'))).toBe(false);
    expect(matcher.isMatch(root.joinPath('other/a.md'))).toBe(false);
  });
});

describe('PlaceholderMatcher', () => {
  it('keeps a wikilink placeholder, which lies under no root', () => {
    const matcher = new PlaceholderMatcher([{ uri: root, exclude: [] }]);

    expect(matcher.isMatch(URI.placeholder('missing-note'))).toBeTruthy();
  });

  it('hides a placeholder under an excluded folder, relative to its root', () => {
    const matcher = new PlaceholderMatcher([
      { uri: root, exclude: ['journal/**'] },
    ]);

    expect(
      matcher.isMatch(URI.placeholder('/workspace/journal/2024-01-01.md'))
    ).toBeFalsy();
    expect(
      matcher.isMatch(URI.placeholder('/workspace/Journal/2024-01-01.md'))
    ).toBeFalsy();
    expect(
      matcher.isMatch(URI.placeholder('/workspace/notes/missing.md'))
    ).toBeTruthy();
  });

  it('matches a wikilink placeholder on its own path', () => {
    const matcher = new PlaceholderMatcher([
      { uri: root, exclude: ['journal/**'] },
    ]);

    expect(matcher.isMatch(URI.placeholder('journal/2024-01-01'))).toBeFalsy();
    // A leading slash in a wikilink means the workspace root
    expect(matcher.isMatch(URI.placeholder('/journal/2024-01-01'))).toBeFalsy();
    expect(matcher.isMatch(URI.placeholder('notes/missing'))).toBeTruthy();
  });

  it('hides a placeholder under a folder an exclude glob names', () => {
    const matcher = new PlaceholderMatcher([
      { uri: root, exclude: ['journal'] },
    ]);

    expect(
      matcher.isMatch(URI.placeholder('/workspace/journal/2024-01-01.md'))
    ).toBeFalsy();
    expect(matcher.isMatch(URI.placeholder('journal/2024-01-01'))).toBeFalsy();
    expect(matcher.isMatch(URI.placeholder('journal-notes'))).toBeTruthy();
  });

  it("applies every root's excludes to a wikilink placeholder", () => {
    const matcher = new PlaceholderMatcher([
      { uri: URI.file('/notes-root'), exclude: [] },
      { uri: URI.file('/journal-root'), exclude: ['journal/**'] },
    ]);

    expect(matcher.isMatch(URI.placeholder('journal/2024-01-01'))).toBeFalsy();
  });
});

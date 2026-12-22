import { URI } from './model/uri';
import { GlobMatcher } from './services/glob-matcher';
import { foamConfigFromVsCodeSettings } from './vscode-settings';

describe('reading Foam settings from .vscode/settings.json', () => {
  it('returns the defaults when there are no settings', () => {
    const config = foamConfigFromVsCodeSettings({});

    expect(config.getTemplatesFolder()).toBe('.foam/templates');
    expect(config.getLegacyDailyNoteSettings()).toEqual({});
  });

  it('reads anything but an object as no settings', () => {
    for (const settings of [null, undefined, [], 'diary', 42]) {
      expect(foamConfigFromVsCodeSettings(settings).getTemplatesFolder()).toBe(
        '.foam/templates'
      );
    }
  });

  it('reads the templates folder', () => {
    const config = foamConfigFromVsCodeSettings({
      'foam.templates.folder': 'templates',
    });

    expect(config.getTemplatesFolder()).toBe('templates');
  });

  it('reads the openDailyNote settings Foam no longer uses, so it can say they are ignored', () => {
    const config = foamConfigFromVsCodeSettings({
      'foam.openDailyNote.directory': 'diary',
      'foam.openDailyNote.filenameFormat': 'dd-mm-yyyy',
      'foam.openDailyNote.fileExtension': 'markdown',
      'foam.openDailyNote.titleFormat': 'fullDate',
    });

    expect(config.getLegacyDailyNoteSettings()).toEqual({
      directory: 'diary',
      filenameFormat: 'dd-mm-yyyy',
      fileExtension: 'markdown',
      titleFormat: 'fullDate',
    });
  });

  it('excludes what is never workspace content, even when the workspace sets its own exclusions', () => {
    const root = URI.file('/workspace');
    const config = foamConfigFromVsCodeSettings({
      'foam.files.exclude': ['drafts/**'],
    });
    const matcher = new GlobMatcher([
      {
        uri: root,
        include: config.getFilesInclude(),
        exclude: config.getFilesExclude(),
      },
    ]);

    for (const path of [
      '.foam/trash/note.md',
      '.foam/templates/new-note.md',
      '.git/note.md',
      '.hg/note.md',
      '.svn/note.md',
      'notes/.DS_Store',
      'notes/Thumbs.db',
    ]) {
      expect(matcher.isMatch(root.joinPath(...path.split('/')))).toBe(false);
    }
    expect(matcher.isMatch(root.joinPath('drafts', 'note.md'))).toBe(false);
    expect(matcher.isMatch(root.joinPath('notes', 'note.md'))).toBe(true);
  });

  it('excludes installed packages by default', () => {
    const root = URI.file('/workspace');
    const config = foamConfigFromVsCodeSettings({});
    const matcher = new GlobMatcher([
      {
        uri: root,
        include: config.getFilesInclude(),
        exclude: config.getFilesExclude(),
      },
    ]);

    for (const path of [
      '.direnv/python-3.10/lib/python3.10/site-packages/pkg/README.md',
      'python-3.14/lib64/python3.14/site-packages/pkg/README.md',
      'vendor/bundle/ruby/3.3.0/gems/rake-13.2.1/README.md',
      '.yarn/sdks/typescript/README.md',
    ]) {
      expect(matcher.isMatch(root.joinPath(...path.split('/')))).toBe(false);
    }
    expect(matcher.isMatch(root.joinPath('notes', 'python.md'))).toBe(true);
    expect(matcher.isMatch(root.joinPath('vendor', 'acme.md'))).toBe(true);
  });

  it('excludes everything under a folder that files.exclude names', () => {
    const root = URI.file('/workspace');
    const config = foamConfigFromVsCodeSettings({
      'files.exclude': { '**/archive': true },
    });
    const matcher = new GlobMatcher([
      {
        uri: root,
        include: config.getFilesInclude(),
        exclude: config.getFilesExclude(),
      },
    ]);

    expect(matcher.isMatch(root.joinPath('archive', 'note.md'))).toBe(false);
    expect(matcher.isMatch(root.joinPath('notes', 'note.md'))).toBe(true);
  });

  it('excludes the files.exclude keys set to true, not those set to false', () => {
    // `false` switches a pattern off, typically one of VS Code's own defaults
    const config = foamConfigFromVsCodeSettings({
      'files.exclude': { '**/drafts/**': true, '**/archive/**': false },
    });

    expect(config.getFilesExclude()).toContain('**/drafts/**');
    expect(config.getFilesExclude()).not.toContain('**/archive/**');
  });

  it('does not let a files.exclude exception exclude the rest of the workspace', () => {
    // Since VS Code 1.145 a `!` key re-includes part of an excluded folder.
    // Passed on as a glob, `!archive/2024` matches every path but that one.
    const root = URI.file('/workspace');
    const config = foamConfigFromVsCodeSettings({
      'files.exclude': { '**/archive/**': true, '!archive/2024': true },
    });
    const matcher = new GlobMatcher([
      {
        uri: root,
        include: config.getFilesInclude(),
        exclude: config.getFilesExclude(),
      },
    ]);

    expect(matcher.isMatch(root.joinPath('notes', 'idea.md'))).toBe(true);
    expect(matcher.isMatch(root.joinPath('archive', '2023', 'old.md'))).toBe(
      false
    );
    // Foam does not apply exceptions: what one re-includes stays excluded
    expect(matcher.isMatch(root.joinPath('archive', '2024', 'kept.md'))).toBe(
      false
    );
  });

  it('does not exclude files that files.exclude hides only next to a sibling', () => {
    // A glob can't check for the sibling, and excluding every match would drop
    // all notes here, not just the ones VS Code hides
    const config = foamConfigFromVsCodeSettings({
      'files.exclude': { '**/*.md': { when: '$(basename).ipynb' } },
    });

    expect(config.getFilesExclude()).not.toContain('**/*.md');
  });

  it('does not exclude gitignored files unless foam.files.excludeGitIgnore is on', () => {
    expect(foamConfigFromVsCodeSettings({}).getExcludeGitIgnore()).toBe(false);
    expect(
      foamConfigFromVsCodeSettings({
        'foam.files.excludeGitIgnore': true,
      }).getExcludeGitIgnore()
    ).toBe(true);
    expect(
      foamConfigFromVsCodeSettings({
        'foam.files.excludeGitIgnore': 'yes',
      }).getExcludeGitIgnore()
    ).toBe(false);
  });

  it('keeps gitignored files when only explorer.excludeGitIgnore is on', () => {
    expect(
      foamConfigFromVsCodeSettings({
        'explorer.excludeGitIgnore': true,
      }).getExcludeGitIgnore()
    ).toBe(false);
  });

  it('ignores values of the wrong type', () => {
    const config = foamConfigFromVsCodeSettings({
      'foam.openDailyNote.directory': 42,
    });

    expect(config.getLegacyDailyNoteSettings()).toEqual({});
  });
});

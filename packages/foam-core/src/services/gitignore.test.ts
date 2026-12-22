import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { URI } from '../model/uri';
import { createGitignoreMatcher } from './gitignore';

const sorted = (paths: string[]) =>
  [...paths].sort((a, b) => a.localeCompare(b));

interface Case {
  name: string;
  gitignore: Record<string, string>;
  files: string[];
  ignored: string[];
}

/** The files among `files` that git ignores in a fresh repository holding `gitignore`. */
function ignoredByGit({ gitignore, files }: Case): string[] {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'foam-gitignore-'));
  try {
    execFileSync('git', ['init', '-q'], { cwd: dir });
    const contents = {
      ...Object.fromEntries(files.map(f => [f, ''])),
      ...gitignore,
    };
    for (const [file, content] of Object.entries(contents)) {
      fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
      fs.writeFileSync(path.join(dir, file), content);
    }
    const listed = execFileSync(
      'git',
      [
        '-c',
        `core.excludesFile=${path.join(dir, 'no-global-excludes')}`,
        'ls-files',
        '--others',
        '--ignored',
        '--exclude-standard',
        '-z',
      ],
      { cwd: dir, encoding: 'utf8' }
    );
    return sorted(listed.split('\0').filter(f => files.includes(f)));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function ignoredByFoam({ gitignore, files }: Case): string[] {
  const root = URI.file('/workspace');
  const isIgnored = createGitignoreMatcher(
    root,
    Object.entries(gitignore).map(([file, content]) => ({
      uri: root.joinPath(file),
      content,
    }))
  );
  return sorted(files.filter(isIgnored));
}

const patternCases: Case[] = [
  {
    name: 'a pattern with no slash matches at any depth',
    gitignore: { '.gitignore': 'draft.md\n' },
    files: ['draft.md', 'notes/draft.md', 'notes/deep/draft.md', 'notes/a.md'],
    ignored: ['draft.md', 'notes/deep/draft.md', 'notes/draft.md'],
  },
  {
    name: 'a leading slash anchors the pattern to the folder of the .gitignore',
    gitignore: { '.gitignore': '/draft.md\n' },
    files: ['draft.md', 'notes/draft.md'],
    ignored: ['draft.md'],
  },
  {
    name: 'a slash in the middle anchors the pattern too',
    gitignore: { '.gitignore': 'notes/draft.md\n' },
    files: ['notes/draft.md', 'other/notes/draft.md'],
    ignored: ['notes/draft.md'],
  },
  {
    name: 'a pattern naming a folder leaves out everything in it',
    gitignore: { '.gitignore': 'generated\n' },
    files: ['generated/a.md', 'generated/deep/b.md', 'notes/generated/c.md'],
    ignored: ['generated/a.md', 'generated/deep/b.md', 'notes/generated/c.md'],
  },
  {
    name: 'a trailing slash matches folders only',
    gitignore: { '.gitignore': 'out/\n' },
    files: ['out/a.md', 'notes/out/b.md', 'other/out'],
    ignored: ['notes/out/b.md', 'out/a.md'],
  },
  {
    name: '* matches within one path segment',
    gitignore: { '.gitignore': 'notes/*.md\n*.tmp.md\n' },
    files: ['notes/a.md', 'notes/sub/b.md', 'c.tmp.md', 'deep/d.tmp.md'],
    ignored: ['c.tmp.md', 'deep/d.tmp.md', 'notes/a.md'],
  },
  {
    name: '? matches one character',
    gitignore: { '.gitignore': 'draft?.md\n' },
    files: ['draft1.md', 'draft10.md', 'draft.md'],
    ignored: ['draft1.md'],
  },
  {
    name: '[...] matches a character in the set, [!...] one outside it',
    gitignore: { '.gitignore': 'draft[0-9].md\nnote[!a].md\n' },
    files: ['draft1.md', 'drafta.md', 'notea.md', 'noteb.md'],
    ignored: ['draft1.md', 'noteb.md'],
  },
  {
    name: 'a leading **/ matches in every folder',
    gitignore: { '.gitignore': '**/logs\n' },
    files: ['logs/a.md', 'deep/er/logs/b.md', 'logbook.md'],
    ignored: ['deep/er/logs/b.md', 'logs/a.md'],
  },
  {
    name: '/**/ matches zero or more folders',
    gitignore: { '.gitignore': 'a/**/b.md\n' },
    files: ['a/b.md', 'a/x/y/b.md', 'x/a/b.md'],
    ignored: ['a/b.md', 'a/x/y/b.md'],
  },
  {
    name: 'a trailing /** matches everything inside, and ! can re-include from it',
    gitignore: { '.gitignore': 'docs/**\n!docs/keep.md\n' },
    files: ['docs/a.md', 'docs/keep.md', 'docs/deep/b.md'],
    ignored: ['docs/a.md', 'docs/deep/b.md'],
  },
  {
    name: 'comments and blank lines match nothing',
    gitignore: { '.gitignore': '# draft.md\n\n   \n' },
    files: ['draft.md', '# draft.md'],
    ignored: [],
  },
  {
    name: '! re-includes a file an earlier pattern ignored',
    gitignore: { '.gitignore': '*.md\n!keep.md\n' },
    files: ['a.md', 'keep.md', 'notes/keep.md', 'notes/b.md'],
    ignored: ['a.md', 'notes/b.md'],
  },
  {
    name: 'the last matching pattern decides',
    gitignore: { '.gitignore': '!keep.md\n*.md\n' },
    files: ['keep.md', 'a.md'],
    ignored: ['a.md', 'keep.md'],
  },
  {
    name: '! cannot re-include a file inside an ignored folder',
    gitignore: { '.gitignore': 'archive/\n!archive/keep.md\n' },
    files: ['archive/keep.md', 'archive/a.md'],
    ignored: ['archive/a.md', 'archive/keep.md'],
  },
  {
    name: 'a backslash makes a leading # or ! literal',
    gitignore: { '.gitignore': '\\#hash.md\n\\!bang.md\n' },
    files: ['#hash.md', '!bang.md', 'hash.md', 'bang.md'],
    ignored: ['!bang.md', '#hash.md'],
  },
  {
    name: 'trailing spaces are dropped unless escaped with a backslash',
    gitignore: { '.gitignore': 'spaces.md   \nspace.md\\ \n' },
    files: ['spaces.md', 'space.md', 'space.md '],
    ignored: ['space.md ', 'spaces.md'],
  },
  {
    name: 'CRLF line endings',
    gitignore: { '.gitignore': 'draft.md\r\n/build\r\n' },
    files: ['draft.md', 'build/a.md'],
    ignored: ['build/a.md', 'draft.md'],
  },
  {
    name: 'a byte order mark before the first pattern',
    gitignore: { '.gitignore': '\uFEFFdraft.md\nother.md\n' },
    files: ['draft.md', 'other.md'],
    ignored: ['draft.md', 'other.md'],
  },
  {
    name: 'braces are literal characters, not alternatives',
    gitignore: { '.gitignore': '*.{md,txt}\n{draft,wip}.md\n' },
    files: [
      'a.md',
      'b.txt',
      'c.{md,txt}',
      'draft.md',
      'wip.md',
      '{draft,wip}.md',
    ],
    ignored: ['c.{md,txt}', '{draft,wip}.md'],
  },
  {
    name: 'parentheses, +, @, |, $ and ^ are literal characters',
    gitignore: {
      '.gitignore':
        'copy (1).md\n+(a).md\n@(b).md\n*(c).md\n?(d).md\na|b.md\nprice$.md\n^top.md\n',
    },
    files: [
      'copy (1).md',
      'copy 1.md',
      'a.md',
      'aa.md',
      '+(a).md',
      'b.md',
      '@(b).md',
      'c.md',
      'x(c).md',
      'd.md',
      'x(d).md',
      '.md',
      'price$.md',
      'price.md',
      '^top.md',
      'top.md',
    ],
    ignored: [
      'copy (1).md',
      '+(a).md',
      '@(b).md',
      'x(c).md',
      'x(d).md',
      'price$.md',
      '^top.md',
    ],
  },
  {
    name: '! after the first character is literal',
    gitignore: { '.gitignore': '*.md\n!(keep).md\n' },
    files: ['keep.md', '(keep).md', 'a.md'],
    ignored: ['a.md', 'keep.md'],
  },
  {
    name: 'a backslash before a letter or digit stands for that character',
    gitignore: { '.gitignore': '\\d.md\nnotes\\drafts\ns[\\d].md\n' },
    files: ['d.md', '1.md', 'notesdrafts', 'notes1rafts', 'sd.md', 's1.md'],
    ignored: ['d.md', 'notesdrafts', 'sd.md'],
  },
  {
    name: '[...] takes POSIX classes',
    gitignore: { '.gitignore': 'draft[[:digit:]].md\n' },
    files: ['draft1.md', 'drafta.md'],
    ignored: ['draft1.md'],
  },
  {
    name: 'a [ with no closing ] matches nothing',
    gitignore: { '.gitignore': 'a[b.md\n' },
    files: ['a[b.md', 'ab.md'],
    ignored: [],
  },
  {
    name: 'a ] right after [ or [! is part of the set',
    gitignore: { '.gitignore': 'a[]x].md\nb[!]].md\n' },
    files: ['a].md', 'ax.md', 'ay.md', 'b].md', 'by.md'],
    ignored: ['a].md', 'ax.md', 'by.md'],
  },
  {
    name: 'a line of slashes matches nothing',
    gitignore: { '.gitignore': '//\n// Build output\n/\ndraft.md\n' },
    files: ['draft.md', 'Build output', 'notes/a.md'],
    ignored: ['draft.md'],
  },
  {
    name: 'a leading ./ or ../ matches nothing',
    gitignore: { '.gitignore': './build/\n./a.md\n../b.md\n' },
    files: ['build/x.md', 'a.md', 'b.md'],
    ignored: [],
  },
  {
    name: 'a dot is a literal character',
    gitignore: { '.gitignore': 'a.md\n' },
    files: ['a.md', 'abmd'],
    ignored: ['a.md'],
  },
  {
    name: 'more than two asterisks between slashes match folders, as ** does',
    gitignore: { '.gitignore': 'a/***/b.md\n***/c/d.md\n' },
    files: ['a/b.md', 'a/x/y/b.md', 'c/d.md', 'x/y/c/d.md'],
    ignored: ['a/b.md', 'a/x/y/b.md', 'c/d.md', 'x/y/c/d.md'],
  },
  {
    name: '** next to other characters matches within one path segment',
    gitignore: { '.gitignore': 'a/x**y.md\n' },
    files: ['a/xy.md', 'a/x1y.md', 'a/x/y.md'],
    ignored: ['a/x1y.md', 'a/xy.md'],
  },
  {
    name: 'several wildcards in one pattern',
    gitignore: {
      '.gitignore': '*a*b*.md\n**/x/**/y/*z/**/w.md\nq/**/r*/**\n',
    },
    files: [
      'ab.md',
      'aab1b2.md',
      'b1a.md',
      'x/y/z/w.md',
      '1/x/2/y/3/y/4z/5/6/w.md',
      'x/z/w.md',
      'q/1/r/2/3.md',
      'q/r1/r2.md',
      'q/r.md',
    ],
    ignored: [
      'ab.md',
      'aab1b2.md',
      'x/y/z/w.md',
      '1/x/2/y/3/y/4z/5/6/w.md',
      'q/1/r/2/3.md',
      'q/r1/r2.md',
    ],
  },
  {
    name: '[...] never matches a slash',
    gitignore: { '.gitignore': 'a[/]b.md\nc[x/]d.md\ne[!x]f/g.md\n' },
    files: ['a/b.md', 'c/d.md', 'cxd.md', 'e/f/g.md', 'e1f/g.md'],
    ignored: ['cxd.md', 'e1f/g.md'],
  },
  {
    name: 'a backwards range in [...] matches its first character only',
    gitignore: { '.gitignore': '[z-a].md\n' },
    files: ['z.md', 'm.md', 'a.md'],
    ignored: ['z.md'],
  },
  {
    name: '[...] takes several ranges, and a - at either end is literal',
    gitignore: { '.gitignore': 'a[0-2x-z].md\nb[-c].md\nd[e-].md\n' },
    files: ['a1.md', 'ay.md', 'a5.md', 'b-.md', 'bc.md', 'd-.md', 'df.md'],
    ignored: ['a1.md', 'ay.md', 'b-.md', 'bc.md', 'd-.md'],
  },
  {
    name: 'an unknown POSIX class matches nothing',
    gitignore: { '.gitignore': 'a[[:vowel:]].md\n' },
    files: ['aa.md', 'av.md'],
    ignored: [],
  },
  {
    name: 'a pattern that ends in a backslash matches nothing',
    gitignore: { '.gitignore': 'draft\\\n' },
    files: ['draft', 'draft\\'],
    ignored: [],
  },
  {
    name: 'a space after an escaped backslash is dropped',
    gitignore: { '.gitignore': 'back\\\\ \n' },
    files: ['back\\', 'back\\ '],
    ignored: ['back\\'],
  },
  {
    name: 'characters outside the basic plane',
    gitignore: { '.gitignore': 'ideas \u{1F4A1}.md\n' },
    files: ['ideas \u{1F4A1}.md', 'ideas.md'],
    ignored: ['ideas \u{1F4A1}.md'],
  },
];

const nestedCases: Case[] = [
  {
    name: 'patterns in a nested .gitignore apply only inside its folder',
    gitignore: { 'notes/.gitignore': 'drafts/\n' },
    files: ['notes/drafts/a.md', 'drafts/b.md'],
    ignored: ['notes/drafts/a.md'],
  },
  {
    name: 'patterns in a nested .gitignore are relative to its folder',
    gitignore: { 'notes/.gitignore': '/a.md\nsub/b.md\n' },
    files: [
      'notes/a.md',
      'a.md',
      'notes/sub/a.md',
      'notes/sub/b.md',
      'sub/b.md',
    ],
    ignored: ['notes/a.md', 'notes/sub/b.md'],
  },
  {
    name: 'a deeper .gitignore can re-include what a shallower one ignores',
    gitignore: {
      '.gitignore': '*.log.md\nprivate/\n',
      'notes/.gitignore': '!keep.log.md\n!private/\n',
    },
    files: [
      'keep.log.md',
      'notes/keep.log.md',
      'notes/other.log.md',
      'private/a.md',
      'notes/private/b.md',
    ],
    ignored: ['keep.log.md', 'notes/other.log.md', 'private/a.md'],
  },
  {
    name: 'a .gitignore inside an ignored folder is not read',
    gitignore: { '.gitignore': 'notes/\n', 'notes/.gitignore': '!a.md\n' },
    files: ['notes/a.md', 'notes/b.md'],
    ignored: ['notes/a.md', 'notes/b.md'],
  },
];

describe('which files a .gitignore leaves out, as git decides it', () => {
  it.each(patternCases)('$name', c => {
    expect(ignoredByGit(c)).toEqual(sorted(c.ignored));
    expect(ignoredByFoam(c)).toEqual(ignoredByGit(c));
  });
});

describe('nested .gitignore files, as git applies them', () => {
  it.each(nestedCases)('$name', c => {
    expect(ignoredByGit(c)).toEqual(sorted(c.ignored));
    expect(ignoredByFoam(c)).toEqual(ignoredByGit(c));
  });
});

describe('createGitignoreMatcher', () => {
  it('ignores nothing without .gitignore files', () => {
    const isIgnored = createGitignoreMatcher(URI.file('/workspace'), []);

    expect(isIgnored('notes/a.md')).toBe(false);
  });

  it.each([
    ['*', '*a'.repeat(6) + 'b', 'a'.repeat(80)],
    ['**/', '**/'.repeat(8) + 'b', 'a/'.repeat(25) + 'a'],
    ['**/ between folders', '**/a/'.repeat(8) + 'b', 'a/'.repeat(40) + 'a'],
  ])('is quick on a pattern with many %s', (_, pattern, file) => {
    const root = URI.file('/workspace');
    const isIgnored = createGitignoreMatcher(root, [
      { uri: root.joinPath('.gitignore'), content: pattern },
    ]);

    const start = performance.now();
    expect(isIgnored(file)).toBe(false);
    expect(performance.now() - start).toBeLessThan(200);
  });

  it('is quick on a line with a long run of spaces', () => {
    const root = URI.file('/workspace');
    const start = performance.now();
    createGitignoreMatcher(root, [
      {
        uri: root.joinPath('.gitignore'),
        content: '#' + ' '.repeat(50_000) + 'a',
      },
    ]);
    expect(performance.now() - start).toBeLessThan(200);
  });

  it('skips a pattern too long for a regular expression', () => {
    const root = URI.file('/workspace');
    const isIgnored = createGitignoreMatcher(root, [
      {
        uri: root.joinPath('.gitignore'),
        content: '*a'.repeat(10_000) + '\ndraft.md\n',
      },
    ]);

    expect(isIgnored('a.md')).toBe(false);
    expect(isIgnored('draft.md')).toBe(true);
  });

  it('skips a .gitignore that is not under the root', () => {
    const root = URI.file('/workspace');
    const isIgnored = createGitignoreMatcher(root, [
      { uri: URI.file('/elsewhere/.gitignore'), content: '*.md\n' },
    ]);

    expect(isIgnored('notes/a.md')).toBe(false);
  });
});

import picomatch from 'picomatch';
import { URI } from '../model/uri';

export interface GitignoreFile {
  uri: URI;
  content: string;
}

interface Rule {
  matches: picomatch.Matcher;
  negated: boolean;
  directoryOnly: boolean;
}

/**
 * `nocase`, as GlobMatcher matches include and exclude globs: git ignores case
 * where the file system does, by default on Windows and macOS.
 */
const MATCH_OPTIONS: picomatch.PicomatchOptions = { dot: true, nocase: true };

// Syntax to picomatch (braces, extglobs, regex groups), literal to git.
const LITERAL_TO_GIT = /[(){}|+@!$^\]]/;

// picomatch reads `\d`, `\w` and the like as regex classes; git reads the letter.
const unescapeWord = (pair: string) =>
  /^\\[a-z0-9]$/i.test(pair) ? pair[1] : pair;

function setEnd(pattern: string, start: number): number {
  let i = start + 1;
  if (pattern[i] === '!' || pattern[i] === '^') {
    i++;
  }
  if (pattern[i] === ']') {
    i++;
  }
  for (; i < pattern.length; i++) {
    if (pattern[i] === '\\') {
      i++;
    } else if (pattern.startsWith('[:', i)) {
      const classEnd = pattern.indexOf(':]', i + 2);
      if (classEnd !== -1) {
        i = classEnd + 1;
      }
    } else if (pattern[i] === ']') {
      return i;
    }
  }
  return -1;
}

function toGlob(pattern: string): string | undefined {
  let glob = '';
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === '\\') {
      glob += unescapeWord(pattern.slice(i, i + 2));
      i++;
    } else if (c === '[') {
      const end = setEnd(pattern, i);
      if (end === -1) {
        // git matches nothing with a pattern whose `[` never closes.
        return undefined;
      }
      // picomatch negates a set with `[^...]` only; git also accepts `[!...]`.
      const set = pattern
        .slice(i + 1, end)
        .replace(/\\./g, unescapeWord)
        .replace(/^!/, '^');
      glob += '[' + set + ']';
      i = end;
    } else {
      glob += LITERAL_TO_GIT.test(c) ? '\\' + c : c;
    }
  }
  // picomatch's `dir/**` also matches `dir` itself; git's matches only what is inside.
  return glob.replace(/\/\*\*$/, '/**/*');
}

function parseRule(line: string): Rule | undefined {
  let pattern = line.replace(/\r$/, '').replace(/(?<!\\) +$/, '');
  if (pattern === '' || pattern.startsWith('#')) {
    return undefined;
  }
  const negated = pattern.startsWith('!');
  if (negated) {
    pattern = pattern.slice(1);
  }
  const directoryOnly = pattern.endsWith('/');
  if (directoryOnly) {
    pattern = pattern.slice(0, -1);
  }
  const anchored = pattern.includes('/');
  const glob = toGlob(pattern.replace(/^\//, ''));
  if (glob === undefined) {
    return undefined;
  }
  return {
    matches: picomatch(anchored ? glob : `**/${glob}`, MATCH_OPTIONS),
    negated,
    directoryOnly,
  };
}

function parseRules(content: string): Rule[] {
  return content
    .replace(/^\uFEFF/, '')
    .split('\n')
    .map(parseRule)
    .filter((rule): rule is Rule => rule !== undefined);
}

/**
 * Whether git would ignore a file under `root`, given the `.gitignore` files
 * in it. The returned function takes the file's path relative to `root`,
 * `/`-separated.
 *
 * Follows git's rules: a deeper `.gitignore` takes precedence over a
 * shallower one, the last matching pattern in a file decides, and nothing
 * inside an ignored folder can be re-included. Files outside `root` are
 * skipped.
 */
export function createGitignoreMatcher(
  root: URI,
  files: GitignoreFile[]
): (relativePath: string) => boolean {
  const rootPrefix = root.path.endsWith('/') ? root.path : root.path + '/';
  const rulesByFolder = new Map<string, Rule[]>();
  for (const file of files) {
    if (file.uri.path.startsWith(rootPrefix)) {
      const folder = file.uri.path.slice(
        rootPrefix.length,
        -'.gitignore'.length
      );
      rulesByFolder.set(folder, parseRules(file.content));
    }
  }
  if (rulesByFolder.size === 0) {
    return () => false;
  }

  const isMatched = (path: string, isDirectory: boolean): boolean => {
    let ignored = false;
    let folderEnd = -1;
    do {
      const folder = path.slice(0, folderEnd + 1);
      const relativePath = path.slice(folder.length);
      for (const rule of rulesByFolder.get(folder) ?? []) {
        if (
          (isDirectory || !rule.directoryOnly) &&
          rule.matches(relativePath)
        ) {
          ignored = !rule.negated;
        }
      }
      folderEnd = path.indexOf('/', folderEnd + 1);
    } while (folderEnd !== -1);
    return ignored;
  };

  const ignoredFolders = new Map<string, boolean>();
  const isInIgnoredFolder = (path: string): boolean => {
    const parentEnd = path.lastIndexOf('/');
    if (parentEnd === -1) {
      return false;
    }
    const parent = path.slice(0, parentEnd);
    let ignored = ignoredFolders.get(parent);
    if (ignored === undefined) {
      ignored = isInIgnoredFolder(parent) || isMatched(parent, true);
      ignoredFolders.set(parent, ignored);
    }
    return ignored;
  };

  return relativePath =>
    isInIgnoredFolder(relativePath) || isMatched(relativePath, false);
}

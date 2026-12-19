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
 * `nocase`: git ignores case where the file system does, its default on
 * Windows and macOS.
 */
const MATCH_OPTIONS: picomatch.PicomatchOptions = { dot: true, nocase: true };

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
  pattern = pattern.replace(/^\//, '');
  // picomatch's `dir/**` also matches `dir` itself; git's matches only what is inside.
  pattern = pattern.replace(/\/\*\*$/, '/**/*');
  // picomatch negates a set with `[^...]` only; git also accepts `[!...]`.
  pattern = pattern.replace(/(?<!\\)\[!/g, '[^');
  return {
    matches: picomatch(anchored ? pattern : `**/${pattern}`, MATCH_OPTIONS),
    negated,
    directoryOnly,
  };
}

function parseRules(content: string): Rule[] {
  return content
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

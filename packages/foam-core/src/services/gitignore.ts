import { URI } from '../model/uri';

export interface GitignoreFile {
  uri: URI;
  content: string;
}

interface Rule {
  regex: RegExp;
  negated: boolean;
  directoryOnly: boolean;
}

const POSIX_CLASSES = new Map([
  ['alnum', 'a-zA-Z0-9'],
  ['alpha', 'a-zA-Z'],
  ['blank', '\\t '],
  ['cntrl', '\\x00-\\x1f\\x7f'],
  ['digit', '0-9'],
  ['graph', '\\x21-\\x7e'],
  ['lower', 'a-z'],
  ['print', '\\x20-\\x7e'],
  ['punct', '\\x21-\\x2f\\x3a-\\x40\\x5b-\\x60\\x7b-\\x7e'],
  ['space', '\\t-\\r '],
  ['upper', 'A-Z'],
  ['xdigit', '0-9a-fA-F'],
]);

const SET_MEMBER = String.raw`(?:\[:[^\]]*:\]|(?!\[:[^\]]*:\])[^\]\\]|\\[^])`;

const PATTERN_TOKEN = new RegExp(
  [
    String.raw`(?<=^|/)(?<folders>\*{2,}/)`,
    String.raw`(?<=^|/)(?<everything>\*{2,})$`,
    String.raw`(?<asterisks>\*+)`,
    String.raw`(?<questionMark>\?)`,
    String.raw`\[(?<negation>[!^]|(?![!^]))(?<members>(?:\]|${SET_MEMBER})${SET_MEMBER}*)\]`,
    String.raw`(?<character>\\[^]|[^\\[])`,
    String.raw`(?<invalid>[^])`,
  ].join('|'),
  'gu'
);

const SET_TOKEN = new RegExp(
  [
    String.raw`\[:(?<posixClass>[^\]]*):\]`,
    String.raw`(?<from>\\[^]|[^\\])-(?<to>\\[^]|[^\\])`,
    String.raw`(?<character>\\[^]|[^\\])`,
  ].join('|'),
  'gu'
);

const codePointOf = (character: string) =>
  [...character].at(-1)!.codePointAt(0)!;

const literal = (character: string) =>
  `\\u{${codePointOf(character).toString(16)}}`;

function toRegExpSet(members: string): string | undefined {
  let set = '';
  for (const { groups } of members.matchAll(SET_TOKEN)) {
    const { posixClass, from, to, character } = groups!;
    if (character !== undefined) {
      set += literal(character);
    } else if (from !== undefined) {
      set += literal(from);
      if (codePointOf(from) <= codePointOf(to)) {
        set += '-' + literal(to);
      }
    } else if (POSIX_CLASSES.has(posixClass)) {
      set += POSIX_CLASSES.get(posixClass);
    } else {
      return undefined;
    }
  }
  return set;
}

// V8 overflows its stack on patterns from about 8,000 characters.
const MAX_PATTERN_LENGTH = 1024;

const ANY_FOLDERS = '(?:[^/]+/)*';
const ANY_CHARACTERS = '[^/]*';

/**
 * `undefined` for a pattern git never matches, such as one with an unclosed `[`,
 * and for one too long to compile.
 */
function toRegExp(pattern: string): RegExp | undefined {
  if (pattern.length > MAX_PATTERN_LENGTH) {
    return undefined;
  }
  let source = '';
  let foldersStart: number | undefined;
  let charactersStart: number | undefined;
  let settledCount = 0;

  // When the same wildcard follows, it can take up whatever this one leaves, so
  // this one's first match is enough. Retrying it would multiply the time taken
  // with each wildcard. JavaScript has no atomic groups to prevent that: a
  // captured lookahead stands in.
  const settle = (start: number | undefined, wildcard: string) => {
    if (start !== undefined) {
      const name = `settled${settledCount++}`;
      const rest = source.slice(start + wildcard.length);
      source =
        source.slice(0, start) +
        `(?=(?<${name}>${wildcard}?${rest}))\\k<${name}>`;
    }
  };

  for (const { groups } of pattern.matchAll(PATTERN_TOKEN)) {
    const token = groups!;
    if (token.folders !== undefined) {
      settle(foldersStart, ANY_FOLDERS);
      foldersStart = source.length;
      charactersStart = undefined;
      source += ANY_FOLDERS;
    } else if (token.everything !== undefined) {
      source += '[^]+';
    } else if (token.asterisks !== undefined) {
      settle(charactersStart, ANY_CHARACTERS);
      charactersStart = source.length;
      source += ANY_CHARACTERS;
    } else if (token.questionMark !== undefined) {
      source += '[^/]';
    } else if (token.character !== undefined) {
      source += literal(token.character);
      if (token.character.endsWith('/')) {
        charactersStart = undefined;
      }
    } else if (token.members !== undefined) {
      const set = toRegExpSet(token.members);
      if (set === undefined) {
        return undefined;
      }
      source += token.negation ? `[^/${set}]` : `(?!/)[${set}]`;
    } else {
      return undefined;
    }
  }
  // Case is ignored, as GlobMatcher does for include and exclude globs: git
  // ignores it where the file system does, by default on Windows and macOS.
  return new RegExp(`^${source}$`, 'iu');
}

function trimUnescapedSpaces(line: string): string {
  let end = 0;
  for (const match of line.matchAll(/\\.|[^ ]/g)) {
    end = match.index + match[0].length;
  }
  return line.slice(0, end);
}

function parseRule(line: string): Rule | undefined {
  let pattern = trimUnescapedSpaces(line.replace(/\r$/, ''));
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
  const regex = toRegExp(
    pattern.includes('/') ? pattern.replace(/^\//, '') : `**/${pattern}`
  );
  return regex && { regex, negated, directoryOnly };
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
          rule.regex.test(relativePath)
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

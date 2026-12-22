import picomatch from 'picomatch';
import { URI } from '../model/uri';
import { IMatcher } from './datastore';
import { createGitignoreMatcher, GitignoreFile } from './gitignore';

/**
 * A workspace root, with the include/exclude globs that apply within it.
 * Globs are relative to the root.
 */
export interface GlobMatcherRoot {
  uri: URI;
  include: string[];
  exclude: string[];
  /** The `.gitignore` files under the root whose rules also exclude files. */
  gitignore?: GitignoreFile[];
}

/**
 * Mirrors VS Code's `workspace.findFiles`:
 *
 * - `dot`: findFiles returns files inside dot-directories.
 * - `nocase`: findFiles follows the filesystem, so on Windows and default macOS
 *   an exclude of `**\/Archive/**` also excludes a folder named `archive`.
 */
const MATCH_OPTIONS: picomatch.PicomatchOptions = { dot: true, nocase: true };

/**
 * findFiles skips a folder an exclude glob matches, and so everything in it:
 * `**\/archive`, the form VS Code's own `files.exclude` uses, excludes
 * `archive/note.md`. picomatch matches such a glob against the folder's path
 * alone, so each one is also tried as `<glob>/**`.
 */
const excludeMatcher = (exclude: string[]) =>
  picomatch([...exclude, ...exclude.map(g => g + '/**')], MATCH_OPTIONS);

const asPrefix = (path: string) => (path.endsWith('/') ? path : path + '/');

function findOwner<R extends { prefix: string }>(
  roots: R[],
  path: string
): R | undefined {
  let owner: R | undefined;
  for (const root of roots) {
    if (
      path.startsWith(root.prefix) &&
      (!owner || root.prefix.length > owner.prefix.length)
    ) {
      owner = root;
    }
  }
  return owner;
}

/**
 * An {@link IMatcher} that answers from the include/exclude globs directly:
 * a path can be tested before it has ever been listed, and {@link refresh}
 * is a no-op.
 */
export class GlobMatcher implements IMatcher {
  public readonly include: string[];
  public readonly exclude: string[];

  private readonly roots: {
    prefix: string;
    isIncluded: picomatch.Matcher;
    isExcluded: picomatch.Matcher;
    isGitignored: (relativePath: string) => boolean;
  }[];

  constructor(roots: GlobMatcherRoot[]) {
    this.roots = roots.map(r => ({
      prefix: asPrefix(r.uri.path),
      isIncluded: picomatch(r.include, MATCH_OPTIONS),
      isExcluded: excludeMatcher(r.exclude),
      isGitignored: createGitignoreMatcher(r.uri, r.gitignore ?? []),
    }));
    this.include = roots.flatMap(r => r.include);
    this.exclude = roots.flatMap(r => r.exclude);
  }

  match(files: URI[]): URI[] {
    return files.filter(f => this.isMatch(f));
  }

  isMatch(uri: URI): boolean {
    const owner = findOwner(this.roots, uri.path);
    if (!owner) {
      return false;
    }
    const relativePath = uri.path.slice(owner.prefix.length);
    return (
      owner.isIncluded(relativePath) &&
      !owner.isExcluded(relativePath) &&
      !owner.isGitignored(relativePath)
    );
  }

  refresh(): Promise<void> {
    return Promise.resolve();
  }
}

/**
 * An {@link IMatcher} for placeholders, which are link targets rather than
 * files.
 *
 * Only exclude globs apply. A placeholder under a workspace root is tested
 * relative to it, like a file. One under no root is tested by its path — a
 * leading slash meaning the workspace root — against every root's excludes.
 */
export class PlaceholderMatcher implements IMatcher {
  public readonly include = ['**/*'];
  public readonly exclude: string[];

  private readonly roots: { prefix: string; isExcluded: picomatch.Matcher }[];
  private readonly isExcludedByAnyRoot: picomatch.Matcher;

  constructor(roots: Omit<GlobMatcherRoot, 'include'>[]) {
    this.roots = roots.map(r => ({
      prefix: asPrefix(r.uri.path),
      isExcluded: excludeMatcher(r.exclude),
    }));
    this.exclude = roots.flatMap(r => r.exclude);
    this.isExcludedByAnyRoot = excludeMatcher(this.exclude);
  }

  match(uris: URI[]): URI[] {
    return uris.filter(u => this.isMatch(u));
  }

  isMatch(uri: URI): boolean {
    const owner = findOwner(this.roots, uri.path);
    return owner
      ? !owner.isExcluded(uri.path.slice(owner.prefix.length))
      : !this.isExcludedByAnyRoot(uri.path.replace(/^\//, ''));
  }

  refresh(): Promise<void> {
    return Promise.resolve();
  }
}

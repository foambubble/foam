import { Resource } from '../model/note';
import { URI, findRootByName } from '../model/uri';
import { FoamWorkspace } from '../model/workspace';
import { isPathWithin } from '../utils/path';
import { PatternPart, dailyNotePathMatcher } from './daily-note-path-pattern';

/**
 * Reads a daily note's date back from where it lies: the inverse of the rule
 * that writes one, over the URIs of a workspace. Returns `undefined` when
 * `pattern` cannot name a day, which is how a workspace whose daily note path
 * is not invertible reports reading them back as unavailable.
 */
export function dailyNoteDateMatcher(
  workspace: FoamWorkspace,
  pattern: PatternPart[] | undefined
): ((uri: URI) => Date | undefined) | undefined {
  const target = pattern && namedRoot(pattern, workspace.roots);
  const match = pattern && dailyNotePathMatcher(target?.pattern ?? pattern);
  if (!match) {
    return undefined;
  }
  // A single root the path names can also hold daily notes inside a folder of
  // that name: a daily note whose template sets no filepath is written there
  // (its writer matches root names only in a multi-root workspace), and so
  // were template ones before root names were matched. Both forms count.
  const matchUnnamed =
    target && workspace.roots.length === 1
      ? dailyNotePathMatcher(pattern)
      : undefined;

  return uri => {
    if (target && !isPathWithin(uri.path, target.root.path)) {
      return undefined;
    }
    const path = workspace.relativePath(uri);
    return match(path) ?? matchUnnamed?.(path);
  };
}

/**
 * Returns the most recent daily note strictly before `before`, or `undefined`
 * when there is none — or when the workspace's daily notes cannot be read back
 * from their paths ({@link dailyNoteDateMatcher}).
 *
 * The workspace is scanned once and the search is bounded by the daily notes
 * that exist, not by a number of days walked backwards, so a note years older
 * than the one being created is still found.
 */
export function findPreviousDailyNote(
  workspace: FoamWorkspace,
  pattern: PatternPart[] | undefined,
  before: Date
): URI | undefined {
  const dateOf = dailyNoteDateMatcher(workspace, pattern);
  if (!dateOf) {
    return undefined;
  }

  // `before` carries a wall-clock time, so the comparison is by day: a note
  // for the same date is not a previous note.
  const cutoff = new Date(
    before.getFullYear(),
    before.getMonth(),
    before.getDate()
  ).getTime();

  let found: { time: number; uri: URI } | undefined;
  // Sorted so that two notes claiming the same date resolve deterministically
  for (const resource of workspace.list().sort(Resource.sortByPath)) {
    const date = dateOf(resource.uri);
    if (!date) {
      continue;
    }
    const time = date.getTime();
    if (time >= cutoff) {
      continue;
    }
    if (!found || time > found.time) {
      found = { time, uri: resource.uri };
    }
  }
  return found?.uri;
}

/**
 * The root a path pattern names, and the pattern read from inside it.
 * Daily notes are written where `FoamWorkspace.resolveNoteUri` puts the
 * template path, so `/notes/journal/...` names the `notes` root and only its
 * notes count, matched against `/journal/...`.
 */
function namedRoot(
  pattern: PatternPart[],
  roots: URI[]
): { root: URI; pattern: PatternPart[] } | undefined {
  const [first, ...rest] = pattern;
  if (first?.kind !== 'literal') {
    return undefined;
  }
  const name = /^\/([^/]+)\//.exec(first.text)?.[1];
  if (name === undefined) {
    return undefined;
  }
  const root = findRootByName(name, roots);
  return (
    root && {
      root,
      pattern: [
        { kind: 'literal', text: first.text.slice(name.length + 1) },
        ...rest,
      ],
    }
  );
}

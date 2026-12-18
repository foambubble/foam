import { Resource } from '../model/note';
import { URI, findRootByName } from '../model/uri';
import { FoamWorkspace } from '../model/workspace';
import { isPathWithin } from '../utils/path';
import { PatternPart, dailyNotePathMatcher } from './daily-note-path-pattern';

/**
 * Reads a daily note's date back from its URI in `workspace`. Returns
 * `undefined` when `pattern` cannot name a day.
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
 * Returns the most recent daily note for a day strictly before the day of
 * `before`, or `undefined` when there is none — or when the workspace's daily
 * notes cannot be read back from their paths ({@link dailyNoteDateMatcher}).
 * There is no limit on how far back it looks; of two notes for the same day,
 * the first by path wins.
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

  const cutoff = new Date(
    before.getFullYear(),
    before.getMonth(),
    before.getDate()
  ).getTime();

  let found: { time: number; uri: URI } | undefined;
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

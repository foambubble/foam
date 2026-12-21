import { Disposable, RelativePattern, Uri, window, workspace } from 'vscode';
import { Config, GitignoreFile, GlobMatcher } from '@foam/core';
import { fromVsCodeUri } from '../utils/vsc-utils';

/** The `.gitignore` files in `folder`, skipping those `exclude` matches. */
export async function readGitignoreFiles(
  folder: Uri,
  exclude: RelativePattern | null
): Promise<GitignoreFile[]> {
  const uris = await workspace.findFiles(
    new RelativePattern(folder, '**/.gitignore'),
    exclude
  );
  const decoder = new TextDecoder('utf-8');
  return Promise.all(
    uris.map(async uri => ({
      uri: fromVsCodeUri(uri),
      content: decoder.decode(await workspace.fs.readFile(uri)),
    }))
  );
}

/**
 * Asks to reload the window when a `.gitignore` in the workspace is created,
 * changed or deleted while `explorer.excludeGitIgnore` is on. `excludes`
 * holds each workspace folder's exclude globs, by folder name: a `.gitignore`
 * they leave out is skipped, as {@link readGitignoreFiles} skips it.
 */
export function promptReloadOnGitignoreChange(
  excludes: Map<string, string[]>
): Disposable {
  const read = new GlobMatcher(
    (workspace.workspaceFolders ?? []).map(folder => ({
      uri: fromVsCodeUri(folder.uri),
      include: ['**/*'],
      exclude: excludes.get(folder.name) ?? [],
    }))
  );
  const watcher = workspace.createFileSystemWatcher('**/.gitignore');
  const prompt = (uri: Uri) => {
    if (Config.getExcludeGitIgnore() && read.isMatch(fromVsCodeUri(uri))) {
      window.showInformationMessage(
        'Foam: Reload the window to use the updated .gitignore'
      );
    }
  };
  return Disposable.from(
    watcher,
    watcher.onDidCreate(prompt),
    watcher.onDidChange(prompt),
    watcher.onDidDelete(prompt)
  );
}

import { Disposable, RelativePattern, Uri, window, workspace } from 'vscode';
import { GitignoreFile } from '@foam/core';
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

/** Asks to reload the window whenever a `.gitignore` in the workspace changes. */
export function promptReloadOnGitignoreChange(): Disposable {
  const watcher = workspace.createFileSystemWatcher('**/.gitignore');
  const prompt = () =>
    window.showInformationMessage(
      'Foam: Reload the window to use the updated .gitignore'
    );
  return Disposable.from(
    watcher,
    watcher.onDidCreate(prompt),
    watcher.onDidChange(prompt),
    watcher.onDidDelete(prompt)
  );
}

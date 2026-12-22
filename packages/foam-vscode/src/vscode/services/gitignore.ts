import { Disposable, Uri, window, workspace } from 'vscode';
import { Config, GlobMatcher } from '@foam/core';
import { fromVsCodeUri } from '../utils/vsc-utils';
import { globsByFolder } from './editor';
import { listFilesInFolder } from './watcher';

const GITIGNORE_GLOB = '**/.gitignore';

function isInExcludedFolder(file: Uri): boolean {
  const folders = workspace.workspaceFolders ?? [];
  const excludes = globsByFolder(Config.getFilesExclude(), folders);
  const matcher = new GlobMatcher(
    folders.map(folder => ({
      uri: fromVsCodeUri(folder.uri),
      include: ['**/*'],
      exclude: excludes.get(folder.name)!,
    }))
  );
  const noteBesideFile = fromVsCodeUri(Uri.joinPath(file, '..', 'note.md'));
  return !matcher.isMatch(noteBesideFile);
}

/**
 * Asks to reload the window when a `.gitignore` in the workspace is created,
 * changed or deleted, or arrives with a folder, while
 * `foam.files.excludeGitIgnore` is on. One in a folder that the exclude settings
 * leave out is skipped: Foam loads nothing it could ignore.
 */
export function promptReloadOnGitignoreChange(): Disposable {
  const gitignores = workspace.createFileSystemWatcher(GITIGNORE_GLOB);
  const folders = workspace.createFileSystemWatcher('**/*', false, true, true);

  const promptFor = (changed: Uri[]) => {
    if (
      Config.getExcludeGitIgnore() &&
      changed.some(uri => !isInExcludedFolder(uri))
    ) {
      window.showInformationMessage(
        'Foam: Reload the window to use the updated .gitignore'
      );
    }
  };
  const promptForFolder = async (uri: Uri) => {
    if (Config.getExcludeGitIgnore()) {
      promptFor(await listFilesInFolder(uri, GITIGNORE_GLOB, null));
    }
  };

  return Disposable.from(
    gitignores,
    gitignores.onDidCreate(uri => promptFor([uri])),
    gitignores.onDidChange(uri => promptFor([uri])),
    gitignores.onDidDelete(uri => promptFor([uri])),
    folders,
    folders.onDidCreate(promptForFolder)
  );
}

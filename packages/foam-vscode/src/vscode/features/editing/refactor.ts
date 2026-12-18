import * as vscode from 'vscode';
import {
  computeDirectoryWikilinkRenameEdits,
  computeWikilinkRenameEdits,
  Foam,
  listDirectoryRenamePairs,
  Logger,
  type URI,
} from '@foam/core';
import { getFoamVsCodeConfig } from '../../config';
import {
  fromVsCodeUri,
  toVsCodeRange,
  toVsCodeUri,
} from '../../utils/vsc-utils';

const MARKDOWN_LINK_NOTIFICATION_KEY =
  'foam.links.sync.markdownLinkNotificationShown';

export default async function activate(
  context: vscode.ExtensionContext,
  foamPromise: Promise<Foam>
) {
  const foam = await foamPromise;

  const pendingDirectoryRenames = new Map<
    string,
    ReturnType<typeof listDirectoryRenamePairs>
  >();

  const syncBeforeRename = async (e: vscode.FileWillRenameEvent) => {
    const syncLinks = getFoamVsCodeConfig<boolean>('links.sync.enable', true);
    pendingDirectoryRenames.clear();
    const directoryRenames: Array<{ key: string; oldUri: URI; newUri: URI }> =
      [];
    const renameEdits = new vscode.WorkspaceEdit();
    let hasMarkdownBacklinks = false;
    for (const { oldUri, newUri } of e.files) {
      const foamOldUri = fromVsCodeUri(oldUri);
      const foamNewUri = fromVsCodeUri(newUri);

      // VS Code can announce a rename for a path that can't be stat'ed.
      let stat: vscode.FileStat;
      try {
        stat = await vscode.workspace.fs.stat(oldUri);
      } catch {
        continue;
      }
      const isDirectory = stat.type === vscode.FileType.Directory;

      if (isDirectory) {
        pendingDirectoryRenames.set(
          oldUri.toString(),
          listDirectoryRenamePairs(foam.workspace, foamOldUri, foamNewUri)
        );
        directoryRenames.push({
          key: oldUri.toString(),
          oldUri: foamOldUri,
          newUri: foamNewUri,
        });
      }

      if (!syncLinks) {
        continue;
      }

      const wikilinkEdits = isDirectory
        ? computeDirectoryWikilinkRenameEdits(
            foam.workspace,
            foam.graph,
            foamOldUri,
            foamNewUri
          )
        : computeWikilinkRenameEdits(
            foam.workspace,
            foam.graph,
            foamOldUri,
            foamNewUri
          );

      for (const { uri, edit } of wikilinkEdits) {
        renameEdits.replace(
          toVsCodeUri(uri),
          toVsCodeRange(edit.range),
          edit.newText
        );
      }

      if (!isDirectory) {
        if (
          foam.graph.getBacklinks(foamOldUri).some(c => c.link.type === 'link')
        ) {
          hasMarkdownBacklinks = true;
        }
      }
    }

    try {
      if (renameEdits.size > 0) {
        // One multi-file WorkspaceEdit leaves VS Code editors dirty or open.
        for (const renameEditForUri of renameEdits.entries()) {
          const [uri, edits] = renameEditForUri;
          const fileEdits = new vscode.WorkspaceEdit();
          fileEdits.set(uri, edits);
          await vscode.workspace.applyEdit(fileEdits);
          const editor = await vscode.workspace.openTextDocument(uri);
          await editor.save();
          await foam.workspace.fetchAndSet(fromVsCodeUri(uri));
        }

        const nUpdates = renameEdits.entries().reduce((acc, entry) => {
          return (acc += entry[1].length);
        }, 0);
        const links = nUpdates > 1 ? 'links' : 'link';
        const nFiles = renameEdits.size;
        const files = nFiles > 1 ? 'files' : 'file';
        Logger.info(
          `Updated links in the following files:`,
          ...renameEdits
            .entries()
            .map(e => vscode.workspace.asRelativePath(e[0]))
        );
        vscode.window.showInformationMessage(
          `Updated ${nUpdates} ${links} across ${nFiles} ${files}.`
        );
      }
    } catch (err) {
      Logger.error('Error while updating references to file', err);
      const renamed = e.files
        .map(f => vscode.workspace.asRelativePath(f.newUri))
        .join(', ');
      vscode.window.showErrorMessage(
        `Foam couldn't update the links to ${renamed}. Check the logs for error details.`
      );
    }

    for (const { key, oldUri, newUri } of directoryRenames) {
      pendingDirectoryRenames.set(
        key,
        listDirectoryRenamePairs(foam.workspace, oldUri, newUri)
      );
    }

    if (
      hasMarkdownBacklinks &&
      !context.globalState.get(MARKDOWN_LINK_NOTIFICATION_KEY)
    ) {
      const vsCodeMarkdownSetting = vscode.workspace
        .getConfiguration('markdown')
        .get<string>('updateLinksOnFileMove.enabled', 'never');
      void context.globalState.update(MARKDOWN_LINK_NOTIFICATION_KEY, true);
      if (vsCodeMarkdownSetting === 'never') {
        void vscode.window
          .showInformationMessage(
            "Foam updated your wikilinks. To also update standard markdown links on rename, enable VS Code's built-in setting.",
            'Enable',
            'Dismiss'
          )
          .then(choice => {
            if (choice === 'Enable') {
              return vscode.workspace
                .getConfiguration('markdown')
                .update(
                  'updateLinksOnFileMove.enabled',
                  'always',
                  vscode.ConfigurationTarget.Global
                );
            }
          });
      }
    }
  };

  // On macOS and Linux, VS Code's file watcher reports no per-file deletes
  // when a directory is deleted.
  const cleanUpBeforeDelete = async (e: vscode.FileWillDeleteEvent) => {
    for (const uri of e.files) {
      // VS Code also announces a delete for a path that is already gone.
      let stat: vscode.FileStat;
      try {
        stat = await vscode.workspace.fs.stat(uri);
      } catch {
        continue;
      }
      if (stat.type !== vscode.FileType.Directory) {
        continue;
      }
      const foamUri = fromVsCodeUri(uri);
      foam.workspace
        .list()
        .filter(r => r.uri.path.startsWith(foamUri.path + '/'))
        .forEach(resource => foam.workspace.delete(resource.uri));
    }
  };

  context.subscriptions.push(
    vscode.workspace.onWillRenameFiles(e => e.waitUntil(syncBeforeRename(e))),

    // On several platforms VS Code's file watcher reports a directory rename
    // as one directory event, without per-file creates.
    vscode.workspace.onDidRenameFiles(e => {
      for (const { oldUri } of e.files) {
        const pairs = pendingDirectoryRenames.get(oldUri.toString());
        if (!pairs) {
          continue;
        }
        pendingDirectoryRenames.delete(oldUri.toString());
        for (const { oldResource, newUri } of pairs) {
          foam.workspace.delete(oldResource.uri);
          foam.workspace.set({ ...oldResource, uri: newUri });
        }
      }
    }),

    vscode.workspace.onWillDeleteFiles(e => e.waitUntil(cleanUpBeforeDelete(e)))
  );
}

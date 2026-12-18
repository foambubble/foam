import { FoamGraph } from '../model/graph';
import { Resource } from '../model/note';
import { URI } from '../model/uri';
import { FoamWorkspace } from '../model/workspace';
import { MarkdownLink } from './markdown-link';
import { WorkspaceTextEdit } from './text-edit';

function buildFutureWorkspace(
  workspace: FoamWorkspace,
  renames: Array<{ oldResource: Resource; newUri: URI }>
): FoamWorkspace {
  const future = new FoamWorkspace(workspace.roots, workspace.defaultExtension);
  for (const resource of workspace.list()) {
    future.set(resource);
  }
  for (const { oldResource, newUri } of renames) {
    future.delete(oldResource.uri);
    future.set({ ...oldResource, uri: newUri });
  }
  return future;
}

function toCorrectCase(lowerId: string, dirUri: URI): string {
  const idSegments = lowerId.split('/');
  const pathSegments = dirUri.path.split('/').filter(Boolean);
  return pathSegments.slice(-idSegments.length).join('/');
}

function computeRenameEditsForPairs(
  workspace: FoamWorkspace,
  graph: FoamGraph,
  renames: Array<{ oldResource: Resource; newUri: URI }>
): WorkspaceTextEdit[] {
  if (renames.length === 0) {
    return [];
  }

  const futureWorkspace = buildFutureWorkspace(workspace, renames);
  const allEdits: WorkspaceTextEdit[] = [];

  for (const { oldResource, newUri } of renames) {
    const connections = graph.getBacklinks(oldResource.uri);
    const oldDirIdentifier = workspace.getDirectoryIdentifier(oldResource.uri);

    for (const connection of connections) {
      if (connection.link.type !== 'wikilink') {
        continue;
      }
      try {
        const { target: linkTarget } = MarkdownLink.analyzeLink(
          connection.link
        );
        let identifier: string;
        if (
          oldDirIdentifier &&
          linkTarget.toLocaleLowerCase() === oldDirIdentifier
        ) {
          const newDirUri = newUri.getDirectory();
          const lowerId = futureWorkspace.getDirectoryIdentifier(newUri);
          identifier = lowerId
            ? toCorrectCase(lowerId, newDirUri)
            : futureWorkspace.getIdentifier(newUri);
        } else {
          identifier = futureWorkspace.getIdentifier(newUri);
        }

        const edit = MarkdownLink.createUpdateLinkEdit(connection.link, {
          target: identifier,
        });
        allEdits.push({ uri: connection.source, edit });
      } catch {
        continue;
      }
    }
  }

  return allEdits;
}

export function computeWikilinkRenameEdits(
  workspace: FoamWorkspace,
  graph: FoamGraph,
  oldUri: URI,
  newUri: URI
): WorkspaceTextEdit[] {
  const oldResource = workspace.find(oldUri);
  if (!oldResource) {
    return [];
  }
  return computeRenameEditsForPairs(workspace, graph, [
    { oldResource, newUri },
  ]);
}

/**
 * Lists every resource indexed under `oldDirUri`, paired with the URI it will
 * live at once the directory has been moved to `newDirUri`.
 */
export function listDirectoryRenamePairs(
  workspace: FoamWorkspace,
  oldDirUri: URI,
  newDirUri: URI
): Array<{ oldResource: Resource; newUri: URI }> {
  const oldDirPrefix = oldDirUri.path + '/';
  return workspace
    .list()
    .filter(r => r.uri.path.startsWith(oldDirPrefix))
    .map(r => ({
      oldResource: r,
      newUri: newDirUri.joinPath(r.uri.path.slice(oldDirPrefix.length)),
    }));
}

export function computeDirectoryWikilinkRenameEdits(
  workspace: FoamWorkspace,
  graph: FoamGraph,
  oldDirUri: URI,
  newDirUri: URI
): WorkspaceTextEdit[] {
  return computeRenameEditsForPairs(
    workspace,
    graph,
    listDirectoryRenamePairs(workspace, oldDirUri, newDirUri)
  );
}

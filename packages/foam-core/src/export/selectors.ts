import { FoamGraph } from '../model/graph';
import { Resource } from '../model/note';
import { URI } from '../model/uri';
import { FoamWorkspace } from '../model/workspace';
import { ExportSelector } from './types';

/** Every note in the workspace, in iteration order. */
export const selectAll = (): ExportSelector => {
  return (workspace: FoamWorkspace, _graph: FoamGraph): Resource[] =>
    workspace.list().filter(resource => resource.type === 'note');
};

/** Every note `predicate` accepts, in workspace iteration order. */
export const selectWhere = (
  predicate: (resource: Resource) => boolean
): ExportSelector => {
  return (workspace: FoamWorkspace, _graph: FoamGraph): Resource[] =>
    workspace
      .list()
      .filter(resource => resource.type === 'note' && predicate(resource));
};

/**
 * The notes `uris` name, in the order given. URIs that don't resolve to a
 * workspace note are dropped.
 */
export const selectByUris = (uris: readonly URI[]): ExportSelector => {
  return (workspace: FoamWorkspace, _graph: FoamGraph): Resource[] => {
    const selected: Resource[] = [];
    const seen = new Set<string>();
    for (const uri of uris) {
      if (seen.has(uri.path)) continue;
      seen.add(uri.path);
      const resource = workspace.find(uri);
      if (resource && resource.type === 'note') {
        selected.push(resource);
      }
    }
    return selected;
  };
};

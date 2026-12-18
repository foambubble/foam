import { FoamWorkspace, FoamGraph, URI, traverseGraph } from '@foam/core';

/**
 * The notes reachable from `entryPoint` within `depth` outgoing-link hops,
 * each once, in breadth-first order with the entry point first and each
 * note's links in source order. Placeholders and attachments are left out;
 * empty when `entryPoint` isn't a note.
 */
export function collectNoteSet(
  workspace: FoamWorkspace,
  graph: FoamGraph,
  entryPoint: URI,
  depth: number
): URI[] {
  const entry = workspace.find(entryPoint);
  if (!entry || entry.type !== 'note') {
    return [];
  }

  const result = traverseGraph(workspace, graph, entry.uri, depth, 'links');
  return result.nodes.filter(n => n.type === 'note').map(n => n.uri);
}

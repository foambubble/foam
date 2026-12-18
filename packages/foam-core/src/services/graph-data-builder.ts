import type { Resource } from '../model/note';
import type { Connection } from '../model/graph';
import type { URI } from '../model/uri';
import { isWithinPath } from '../utils/path';

export interface GraphNodeData {
  id: string;
  type: string;
  title: string;
  properties: { color?: string; [key: string]: unknown };
  tags: Array<{ label: string }>;
}

export interface BuiltGraphData {
  nodeInfo: Record<string, GraphNodeData>;
  links: Array<{ source: string; target: string }>;
}

export interface GraphBuilderOptions {
  /**
   * Maps a resource URI to the node ID used in the graph. Returning
   * `undefined` excludes the resource (and any connections to/from it) from
   * the graph.
   */
  resourceToId: (uri: URI) => string | undefined;
  /**
   * Transforms the frontmatter properties stored on each node. Defaults to
   * passing the resource's properties through unchanged.
   *
   * Anything that publishes the graph data must restrict this to an
   * allowlist: raw frontmatter can contain private fields.
   */
  transformProperties?: (
    properties: Record<string, unknown>,
    resource: Resource
  ) => GraphNodeData['properties'];
  /**
   * Whether to include placeholder nodes (link targets that match no
   * resource) linked from an included resource. Defaults to `false`.
   */
  includePlaceholders?: boolean;
  /**
   * Workspace roots whose folders become `folder` nodes. Each folder holding
   * an included resource, directly or in a subfolder, links to its
   * subfolders and to the resources directly inside it. A root gets no node
   * of its own, and placeholders belong to no folder.
   *
   * A folder's id is `folder:` followed by its path, so `resourceToId` must
   * not return ids of that form. Defaults to no roots, and so no folders.
   */
  folderRoots?: URI[];
}

export function buildGraphData(
  resources: Resource[],
  connections: Connection[],
  options: GraphBuilderOptions
): BuiltGraphData {
  const {
    resourceToId,
    transformProperties,
    includePlaceholders = false,
    folderRoots = [],
  } = options;
  const nodeInfo: Record<string, GraphNodeData> = {};
  const links = new Map<string, { source: string; target: string }>();

  for (const resource of resources) {
    const id = resourceToId(resource.uri);
    if (id === undefined) {
      continue;
    }
    const title =
      resource.type === 'note' ? resource.title : resource.uri.getBasename();
    nodeInfo[id] = {
      id,
      type:
        resource.type === 'note'
          ? (resource.properties.type ?? 'note')
          : resource.type,
      title,
      properties: transformProperties
        ? transformProperties(resource.properties ?? {}, resource)
        : (resource.properties ?? {}),
      tags: resource.tags.map(tag => ({ label: tag.label })),
    };

    const root = folderRoots.find(r => isWithinPath(resource.uri, r));
    let childId = id;
    let folder = resource.uri.getDirectory();
    // compared by length: drive letters may differ in case from the root's
    while (root && folder.path.length > root.path.length) {
      const folderId = `folder:${folder.path}`;
      links.set(`${folderId}->${childId}`, {
        source: folderId,
        target: childId,
      });
      if (folderId in nodeInfo) {
        break;
      }
      nodeInfo[folderId] = {
        id: folderId,
        type: 'folder',
        title: folder.getBasename(),
        properties: {},
        tags: [],
      };
      childId = folderId;
      folder = folder.getDirectory();
    }
  }

  for (const connection of connections) {
    const sourceId = resourceToId(connection.source);
    if (sourceId === undefined) {
      continue;
    }

    const isPlaceholder = connection.target.isPlaceholder();

    if (isPlaceholder && !includePlaceholders) {
      continue;
    }

    let targetId = resourceToId(connection.target);

    if (isPlaceholder) {
      targetId = targetId ?? connection.target.path;
      if (!(targetId in nodeInfo)) {
        nodeInfo[targetId] = {
          id: targetId,
          type: 'placeholder',
          title: targetId,
          properties: {},
          tags: [],
        };
      }
    } else if (targetId === undefined) {
      continue;
    }

    links.set(`${sourceId}->${targetId}`, {
      source: sourceId,
      target: targetId,
    });
  }

  return { nodeInfo, links: Array.from(links.values()) };
}

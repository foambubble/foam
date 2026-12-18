import { FoamGraph } from '../../model/graph';
import { Resource, ResourceLink } from '../../model/note';
import { URI } from '../../model/uri';
import { FoamWorkspace } from '../../model/workspace';
import { isWithinPath } from '../../utils/path';
import { getIncludeAssetMatcher } from '../config';
import { selectAll } from '../selectors';
import type {
  AssetResolution,
  PublishLocation,
  PublishTarget,
} from '../target';
import { ExportAssetMatcher, ExportConfig, ExportContext } from '../types';

const resolveContentRoot = (config: ExportConfig): URI | null => {
  if (!config.contentRoot) {
    return null;
  }

  if (config.contentRoot instanceof URI) {
    return config.contentRoot.asPlain();
  }

  return config.workspace.resolveUri(config.contentRoot).asPlain();
};

const isExportableAssetLink = (link: ResourceLink) =>
  link.type === 'wikilink' || link.type === 'link';

const collectLinkedAssets = (
  notes: Resource[],
  graph: FoamGraph,
  workspace: FoamWorkspace,
  contentRoot: URI | null,
  includeAsset: ExportAssetMatcher
): Resource[] => {
  const assets = new Map<string, Resource>();
  const linkedFromByAsset = new Map<string, Resource[]>();

  notes.forEach(note => {
    note.links.forEach(link => {
      if (!isExportableAssetLink(link)) {
        return;
      }

      const resolvedUri = workspace.resolveLink(note, link).asPlain();
      if (resolvedUri.isPlaceholder()) {
        return;
      }

      const resource = workspace.find(resolvedUri);
      if (!resource || resource.type === 'note') {
        return;
      }

      const linkedFrom = linkedFromByAsset.get(resource.uri.path) ?? [];
      if (!linkedFrom.some(candidate => candidate.uri.isEqual(note.uri))) {
        linkedFrom.push(note);
        linkedFromByAsset.set(resource.uri.path, linkedFrom);
      }

      if (
        !includeAsset(resource, {
          workspace,
          graph,
          contentRoot,
          exportedNotes: notes,
          linkedFrom,
        })
      ) {
        return;
      }

      assets.set(resource.uri.path, resource);
    });
  });

  return Array.from(assets.values());
};

export const createExportContext = (
  config: ExportConfig,
  target: PublishTarget
): ExportContext => {
  const graph = config.graph ?? FoamGraph.fromWorkspace(config.workspace);
  const includeAssetMatcher = getIncludeAssetMatcher(config);
  const contentRoot = resolveContentRoot(config);
  const runtimeContext = {
    workspace: config.workspace,
    graph,
    contentRoot,
  };

  const selector = config.select ?? selectAll();
  const notes = selector(config.workspace, graph).filter(resource => {
    if (resource.type !== 'note') return false;
    if (contentRoot && !isWithinPath(resource.uri.asPlain(), contentRoot)) {
      return false;
    }
    return true;
  });

  const selectedByPath = new Set(notes.map(n => n.uri.path));
  const include = (resource: Resource): boolean =>
    selectedByPath.has(resource.uri.path);

  const linkedAssets = collectLinkedAssets(
    notes,
    graph,
    config.workspace,
    contentRoot,
    includeAssetMatcher
  );
  const resources = [...notes, ...linkedAssets];

  const context: ExportContext = {
    ...runtimeContext,
    site: config.site,
    include,
    resources,
    notes,
    assets: linkedAssets,
    locations: new Map<string, PublishLocation>(),
    assetResolutions: new Map<string, AssetResolution>(),
  };

  for (const note of notes) {
    const location = target.locator.locate(note.uri, context);
    if (location) {
      context.locations.set(note.uri.path, location);
    }
  }

  for (const asset of linkedAssets) {
    context.assetResolutions.set(
      asset.uri.path,
      target.assetStrategy.resolve(asset, context)
    );
  }

  return context;
};

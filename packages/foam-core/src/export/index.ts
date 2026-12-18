import { createExportContext } from './bootstrap/create-context';
import { buildExportedGraph } from './derive/build-site-graph';
import { buildExportedSite } from './derive/build-site-metadata';
import type { PublishTarget } from './target';
import { transformNote } from './transform/transform-note';
import {
  ExportArtifactSet,
  ExportConfig,
  ExportContext,
  ExportedAsset,
  ExportedRoute,
} from './types';

export * from './types';
export * from './asset-filters';
export * from './target';

/**
 * Exports through `target`, returning the artifact set it hands to
 * `target.emit`.
 */
export const buildSite = async (
  config: ExportConfig,
  target: PublishTarget
): Promise<ExportArtifactSet> => {
  const context = createExportContext(config, target);
  const transformedNotes = await Promise.all(
    context.notes.map(note => transformNote(note, context, target.linkRewriter))
  );
  const notes = transformedNotes.map(result => result.note);
  const diagnostics = transformedNotes.flatMap(result => result.diagnostics);

  const routes = materialiseRoutes(context);
  const assets = materialiseAssets(context);

  const artifactSet: ExportArtifactSet = {
    site: buildExportedSite(context, context.notes, routes),
    graph: buildExportedGraph(context, context.notes, routes),
    notes,
    assets,
    routes,
    diagnostics,
  };

  await target.emit(artifactSet);

  return artifactSet;
};

const materialiseRoutes = (context: ExportContext): ExportedRoute[] =>
  context.notes
    .map(note => {
      const location = context.locations.get(note.uri.path);
      return location ? { sourceUri: note.uri, route: location.href } : null;
    })
    .filter((entry): entry is ExportedRoute => entry !== null);

const materialiseAssets = (context: ExportContext): ExportedAsset[] =>
  context.assets
    .map(asset => {
      const resolution = context.assetResolutions.get(asset.uri.path);
      if (!resolution || resolution.kind !== 'file') return null;
      return { sourceUri: asset.uri, outputPath: resolution.outputPath };
    })
    .filter((entry): entry is ExportedAsset => entry !== null);

import { FoamGraph } from '../model/graph';
import { Resource } from '../model/note';
import { URI } from '../model/uri';
import { FoamWorkspace } from '../model/workspace';
import type { AssetResolution, PublishLocation } from './target';

export interface ExportRuntimeContext {
  workspace: FoamWorkspace;
  graph: FoamGraph;
  contentRoot: URI | null;
}

export interface ExportSiteContext extends ExportRuntimeContext {
  notes: Resource[];
  routes: ExportedRoute[];
}

export type ExportValueResolver<TValue, TContext> =
  TValue | ((context: TContext) => TValue);

/**
 * Selects the notes that make it into the export, in the order they should
 * appear in the output.
 */
export type ExportSelector = (
  workspace: FoamWorkspace,
  graph: FoamGraph
) => Resource[];

/** `includeAsset` is only asked about assets linked from exported notes. */
export interface ExportAssetContext extends ExportRuntimeContext {
  /** The note set that made it into the exported site. */
  exportedNotes: Resource[];
  /** Exported notes that currently link to this asset. */
  linkedFrom: Resource[];
}

export type ExportAssetMatcher = (
  resource: Resource,
  context: ExportAssetContext
) => boolean;

export type ExportHomepageMatcher =
  | string
  | URI
  | Resource
  | ((note: Resource, context: ExportSiteContext) => boolean);

export interface ExportSiteConfig {
  title?: ExportValueResolver<string | undefined, ExportSiteContext>;
  description?: ExportValueResolver<string | undefined, ExportSiteContext>;
  homepage?: ExportHomepageMatcher;
}

export interface ExportConfig {
  workspace: FoamWorkspace;
  graph?: FoamGraph;
  contentRoot?: string | URI;
  /**
   * Selects which notes the export emits, and in what order. Defaults to
   * every note in workspace iteration order. Whatever it selects outside
   * `contentRoot` is dropped.
   */
  select?: ExportSelector;
  /**
   * Selects which linked assets are exportable.
   */
  includeAsset?: ExportAssetMatcher;
  site?: ExportSiteConfig;
}

export interface ExportedBacklink {
  route: string;
  title: string;
  sourceUri: URI;
}

export interface ExportedNote {
  sourceUri: URI;
  route: string;
  title: string;
  description?: string;
  properties: Record<string, unknown>;
  /** The note's source with links rewritten, line for line. */
  markdown: string;
  /**
   * `markdown` without the frontmatter and, when the title comes from it,
   * the first H1.
   */
  body: string;
  backlinks: ExportedBacklink[];
}

export interface ExportedAsset {
  sourceUri: URI;
  outputPath: string;
}

export interface ExportedRoute {
  sourceUri: URI;
  route: string;
}

export interface ExportedSite {
  title?: string;
  description?: string;
  homepageRoute: string | null;
}

/**
 * Runtime-compatible with the `GraphData` payload expected by
 * `@foam/graph-view`.
 */
export interface ExportedGraphNode {
  id: string;
  type: string;
  title: string;
  properties: { color?: string; [key: string]: unknown };
  tags: Array<{ label: string }>;
}

export interface ExportedGraphLink {
  source: string;
  target: string;
}

export interface ExportedGraphData {
  nodeInfo: Record<string, ExportedGraphNode>;
  links: ExportedGraphLink[];
}

export interface ExportedDiagnostic {
  level: 'warning';
  code: 'unresolved-link';
  sourceUri: URI;
  sourceRoute: string;
  link: string;
  target: string;
  message: string;
}

export interface ExportArtifactSet {
  site: ExportedSite;
  graph: ExportedGraphData;
  /** In selection order — same order the selector handed to the pipeline. */
  notes: ExportedNote[];
  /**
   * The assets resolved as `file`, in the order they were first encountered
   * by walking the selected notes' links.
   */
  assets: ExportedAsset[];
  /** In selection order — same as `notes`. */
  routes: ExportedRoute[];
  diagnostics: ExportedDiagnostic[];
}

export interface ExportContext extends ExportRuntimeContext {
  site?: ExportSiteConfig;
  include: (resource: Resource) => boolean;
  resources: Resource[];
  notes: Resource[];
  assets: Resource[];
  /** The location of each note the target located, keyed by URI.path. */
  locations: Map<string, PublishLocation>;
  /** The target's resolution for each asset, keyed by URI.path. */
  assetResolutions: Map<string, AssetResolution>;
}

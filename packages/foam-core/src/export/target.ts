import type { Resource, ResourceLink } from '../model/note';
import type { TextEdit } from '../services/text-edit';
import type { URI } from '../model/uri';
import type { ExportArtifactSet, ExportContext } from './types';

/**
 * Where a note lives in the target's output. `sectionAnchor` and `sectionId`
 * must agree, modulo the `#` prefix.
 */
export interface PublishLocation {
  /** What goes into `href="…"` for a link to this note. */
  href: string;
  /** What goes into `href="…"` for a link to a specific section of this note. */
  sectionAnchor(slug: string): string;
  /** What goes onto the section heading's `id="…"` attribute. */
  sectionId(slug: string): string;
}

/**
 * `locate` is called once per selected note, while `context.locations` and
 * `context.assetResolutions` are still incomplete: it must not read them.
 */
export interface PublishLocator {
  locate(uri: URI, context: ExportContext): PublishLocation | null;
}

/**
 * How a linked asset is materialised in the output:
 * - `file`: written to `outputPath` and linked to.
 * - `inline`: embedded in the document by the target's own `emit`.
 * - `skip`: left out; links to it resolve as `excluded`.
 */
export type AssetResolution =
  { kind: 'file'; outputPath: string } | { kind: 'inline' } | { kind: 'skip' };

/**
 * `resolve` is called once per linked asset, after every note is located:
 * it may read `context.locations` but not `context.assetResolutions`, which
 * is still incomplete.
 */
export interface AssetStrategy {
  resolve(asset: Resource, context: ExportContext): AssetResolution;
}

/**
 * A link the pipeline has resolved against the export:
 * - `in-set`: to a note in this export.
 * - `in-set-asset`: to an asset the target keeps.
 * - `excluded`: to a workspace resource this export leaves out.
 * - `unresolved`: to no workspace resource.
 */
export interface ResolvedLink {
  original: ResourceLink;
  resolution:
    | { kind: 'in-set'; targetResource: Resource; location: PublishLocation }
    | {
        kind: 'in-set-asset';
        targetResource: Resource;
        assetResolution: AssetResolution;
      }
    | { kind: 'excluded'; targetResource: Resource }
    | { kind: 'unresolved'; targetPath: string };
  /** Section/fragment portion of the link, if any. */
  section: string | undefined;
}

/**
 * A `TextEdit` against the note's markdown source, or `leave` to keep the
 * link as written.
 */
export type LinkRewriteResult =
  { kind: 'edit'; edit: TextEdit } | { kind: 'leave' };

export interface SourceLinkRewriter {
  /** An edit `rewrite` returns must not add or remove lines. */
  rewrite(
    link: ResolvedLink,
    note: Resource,
    context: ExportContext
  ): LinkRewriteResult;
}

export interface PublishTarget {
  locator: PublishLocator;
  assetStrategy: AssetStrategy;
  linkRewriter: SourceLinkRewriter;
  emit(artifactSet: ExportArtifactSet): Promise<void>;
}

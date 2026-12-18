import { ExportArtifactSet, PublishTarget } from '@foam/core';
import { starlightAssetStrategy } from './asset-strategy';
import { writeStarlightSite } from './index';
import { starlightLinkRewriter } from './link-rewriter';
import { starlightLocator } from './locator';

export interface StarlightTargetOptions {
  outputDir: string;
  /** Public site URL (used for `<link rel="canonical">`, sitemap, etc.). */
  siteUrl?: string;
  /** Path to a prebuilt `foam-graph.standalone.js` bundle. */
  graphBundlePath?: string;
  /** Path to a favicon (SVG) to copy into `public/favicon.svg`. */
  faviconPath?: string;
  /**
   * When true (default) the scaffold files (`astro.config.mjs`,
   * `package.json`, components, etc.) are written. Set to false to keep
   * an existing scaffold in place.
   */
  includeProjectScaffold?: boolean;
}

export class StarlightTarget implements PublishTarget {
  readonly locator = starlightLocator;
  readonly assetStrategy = starlightAssetStrategy;
  readonly linkRewriter = starlightLinkRewriter;

  constructor(private readonly options: StarlightTargetOptions) {}

  async emit(artifactSet: ExportArtifactSet): Promise<void> {
    await writeStarlightSite({
      artifactSet,
      outputDir: this.options.outputDir,
      siteUrl: this.options.siteUrl,
      graphBundlePath: this.options.graphBundlePath,
      faviconPath: this.options.faviconPath,
      includeProjectScaffold: this.options.includeProjectScaffold,
    });
  }
}

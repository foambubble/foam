/*global markdownit:readonly*/

import { Resource } from '@foam/core';
import { ResourceParser } from '@foam/core';
import { SourceReader } from '@foam/core';
import { RenderContext } from '@foam/core';
import { FoamQueryRenderEvent, ToHref } from '@foam/core';

/**
 * The web-extension `markdownItFoamQuery` ignores `readSource`, `parser` and
 * `createInnerMd`.
 */
export interface FoamQueryOptions {
  isTrusted: () => boolean;
  /**
   * Builds the `href` value for a note link emitted by query results. Receives
   * the full `URI` (including any `fragment`), returns the raw href string or
   * `null` to render the title as plain text.
   */
  toHref: ToHref;
  getCurrentResource?: () => Resource | null;

  /**
   * Returns the instance that renders source-derived cells; it is called
   * mid-render, so it may be the outer `md` itself.
   */
  createInnerMd?: () => markdownit;

  readSource?: SourceReader;

  /**
   * When given, links inside source-derived cells are rewritten to absolute
   * workspace paths.
   */
  parser?: ResourceParser;

  /**
   * Shared cycle-detection stack. Pass the same instance into the embed
   * plugin too — otherwise embed↔query cycles aren't caught.
   */
  renderContext: RenderContext;

  /**
   * Called after each foam-query fence renders; the returned string replaces
   * the fence's HTML.
   */
  onDidRender?: (event: FoamQueryRenderEvent) => string;
}

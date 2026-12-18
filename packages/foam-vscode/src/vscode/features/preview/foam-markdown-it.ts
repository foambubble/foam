/*global markdownit:readonly*/

import MarkdownIt from 'markdown-it';
import markdownItFootnote from 'markdown-it-footnote';
import {
  FoamQueryRenderEvent,
  FoamWorkspace,
  FoamGraph,
  Resource,
  ResourceParser,
  RenderContext,
  ToHref,
  URI,
  createRenderContext,
} from '@foam/core';
import { default as markdownItFoamTags } from './tag-highlight';
import { default as markdownItWikilinkNavigation } from './wikilink-navigation';
import { default as markdownItRemoveLinkReferences } from './remove-wikilink-references';
import { default as markdownItWikilinkEmbed } from './wikilink-embed';
import { default as escapeWikilinkPipes } from './escape-wikilink-pipes';
import { default as markdownItBlockAnchorIds } from './block-anchor-ids';
import { default as markdownItFoamQuery } from './foam-query-renderer';
import { LinkResolver } from './wikilink-navigation';

export interface FoamMarkdownItOptions {
  workspace: FoamWorkspace;
  graph: FoamGraph;
  parser: ResourceParser;
  linkResolver: LinkResolver;
  /** Resolves the active resource for `$current` and self-fragment embeds. */
  getCurrentResource: () => Resource | null;
  /** Whether foam-query may execute JS. Defaults to `() => false`. */
  isTrusted?: () => boolean;
  /**
   * Builds the `href` for note links in foam-query results; `null` renders the
   * title as plain text. Defaults to the URI's path.
   */
  toHref?: ToHref;
  /** Whether the host is a virtual workspace (no local FS). Defaults to false. */
  isVirtualWorkspace?: () => boolean;
  /** Whether to render `[^id]` footnotes. Defaults to true. */
  footnotes?: boolean;
  /** Defaults to `resolve`. */
  directoryMode?: 'resolve' | 'disabled';
  /** Default embed note type, e.g. `full-card`. */
  getEmbedNoteType?: () => string;
  innerMdOptions?: { html?: boolean };
  /** Defaults to a fresh context; pass one in to share it across calls. */
  renderContext?: RenderContext;
  onDidRender?: (event: FoamQueryRenderEvent) => string;
  /**
   * Returns the instance that renders note embeds and foam-query
   * source-derived cells. It is called during a render, so it must be safe
   * to re-enter. Defaults to a fresh instance built by this factory from the
   * same options.
   */
  createInnerMd?: () => markdownit;
  /**
   * Installers run on every instance this factory builds, including the inner
   * instances when `createInnerMd` is not given, after the Foam plugins.
   */
  extensions?: ((md: markdownit) => void)[];
}

/**
 * Installs the Foam plugins on `target`, or on a fresh instance when it is
 * omitted, and returns that instance.
 */
export function createFoamMarkdownIt(
  options: FoamMarkdownItOptions,
  target?: markdownit
): markdownit {
  const {
    workspace,
    graph,
    parser,
    linkResolver,
    directoryMode,
    getCurrentResource,
    isTrusted = () => false,
    toHref = (uri: URI) => uri.path,
    isVirtualWorkspace,
    getEmbedNoteType,
    footnotes = true,
    innerMdOptions = { html: true },
    renderContext = createRenderContext(),
    onDidRender,
    extensions,
  } = options;

  const md = target ?? MarkdownIt(innerMdOptions);

  const outerHtmlOption =
    (md as { options?: { html?: boolean } }).options?.html ??
    innerMdOptions.html ??
    true;

  const createInnerMd =
    options.createInnerMd ??
    ((): markdownit =>
      createFoamMarkdownIt(
        { ...options, renderContext },
        MarkdownIt({ html: outerHtmlOption })
      ));

  let r = escapeWikilinkPipes(md);
  if (footnotes) {
    r = r.use(markdownItFootnote);
  }
  r = markdownItWikilinkEmbed(r, workspace, parser, {
    getCurrentResource,
    createInnerMd,
    renderContext,
    isVirtualWorkspace,
    getEmbedNoteType,
  });
  r = markdownItFoamTags(r, workspace);
  r = markdownItWikilinkNavigation(r, workspace, {
    linkResolver,
    directoryMode,
  });
  r = markdownItRemoveLinkReferences(r, workspace);
  r = markdownItBlockAnchorIds(r);
  r = markdownItFoamQuery(r, workspace, graph, {
    isTrusted,
    toHref,
    getCurrentResource,
    createInnerMd,
    parser,
    renderContext,
    onDidRender,
  });
  if (extensions) {
    for (const ext of extensions) ext(r);
  }
  return r;
}

/*global markdownit:readonly*/

import markdownItRegex from 'markdown-it-regex';
import { FoamWorkspace } from '@foam/core';
import { Logger } from '@foam/core';
import { MarkdownLink } from '@foam/core';
import { Range } from '@foam/core';
import { Resource } from '@foam/core';
import { escapeHtml } from '@foam/core';
import { isEmpty } from 'lodash';
import { toSlug } from '@foam/core';
import { isNone } from '@foam/core';

/** String fields are HTML-escaped when rendered: return them unescaped. */
export interface ResolvedLinkRendering {
  /** href to put on the anchor; null/undefined renders as plain text. */
  href?: string | null;
  /** CSS class(es), space-separated. Defaults to `foam-note-link`. */
  className?: string;
  /** title attribute; defaults to `${resource.title}${formattedFragment}`. */
  title?: string;
  /** Visible label; defaults to alias or `${resource.title}${formattedFragment}`. */
  label?: string;
}

/**
 * `linkFragment` is already normalized (e.g. `#__blockid`, `#section-slug`);
 * `formattedFragment` is the user-facing form (`#^blockid`, `#Section`).
 */
export type LinkResolver = (input: {
  resource: Resource;
  linkFragment: string;
  formattedFragment: string;
  alias: string | undefined;
}) => ResolvedLinkRendering;

export interface WikilinkNavigationOptions {
  linkResolver: LinkResolver;
  /**
   * Whether `[[dir]]` falls back to the directory's index file, mirroring
   * `foam.links.directory.mode`. Defaults to `resolve`.
   */
  directoryMode?: 'resolve' | 'disabled';
}

export const markdownItWikilinkNavigation = (
  md: markdownit,
  workspace: FoamWorkspace,
  options: WikilinkNavigationOptions
) => {
  const { linkResolver, directoryMode = 'resolve' } = options;
  md.use(markdownItRegex, {
    name: 'connect-wikilinks',
    regex: /(?=[^!])\[\[([^[\]]+?)\]\]/,
    replace: (wikilink: string) => {
      try {
        const { target, section, blockId, alias } = MarkdownLink.analyzeLink({
          rawText: '[[' + wikilink + ']]',
          type: 'wikilink',
          range: Range.create(0, 0),
          isEmbed: false,
        });
        const formattedFragment = blockId
          ? `#^${blockId}`
          : section
            ? `#${section}`
            : '';
        const linkFragment = blockId
          ? `#__${blockId}`
          : section
            ? `#${toSlug(section)}`
            : '';
        const label = isEmpty(alias) ? `${target}${formattedFragment}` : alias;

        if (target.length === 0) {
          const fragmentTitle = blockId ? `^${blockId}` : section;
          return getResourceLink(fragmentTitle, linkFragment, label);
        }

        const resource =
          workspace.find(target) ??
          (directoryMode === 'resolve'
            ? workspace.listByDirectoryIdentifier(target)[0]
            : null);
        if (isNone(resource)) {
          return getPlaceholderLink(label);
        }

        const rendering = linkResolver({
          resource,
          linkFragment,
          formattedFragment,
          alias,
        });
        const defaultLabel = isEmpty(alias)
          ? `${resource.title}${formattedFragment}`
          : alias;
        const renderedLabel = rendering.label ?? defaultLabel;
        const renderedTitle =
          rendering.title ?? `${resource.title}${formattedFragment}`;

        if (rendering.href === null || rendering.href === undefined) {
          return renderedLabel;
        }

        const className = escapeHtml(rendering.className ?? 'foam-note-link');
        const safeTitle = escapeHtml(renderedTitle);
        const safeHref = escapeHtml(rendering.href);
        const safeLabel = escapeHtml(renderedLabel);
        return `<a class="${className}" title="${safeTitle}" href="${safeHref}" data-href="${safeHref}">${safeLabel}</a>`;
      } catch (e) {
        Logger.error(
          `Error while creating link for [[${wikilink}]] in Preview panel`,
          e
        );
        return getPlaceholderLink(wikilink);
      }
    },
  });
  // VS Code builds the outline and heading slugs from each heading's text
  // tokens, and skips the custom tokens markdown-it-regex creates.
  md.core.ruler.push('connect-wikilinks-text', state => {
    for (const block of state.tokens) {
      for (const token of block.children ?? []) {
        if (token.type === 'connect-wikilinks') {
          const text = new state.Token('text', '', 0);
          text.content = `[[${token.content}]]`;
          token.children = [text];
        }
      }
    }
  });
  return md;
};

const getPlaceholderLink = (content: string) =>
  `<a class="foam-placeholder-link" title="Link to non-existing resource" href="javascript:void(0);">${escapeHtml(
    content
  )}</a>`;

const getResourceLink = (title: string, link: string, label: string) => {
  const safeTitle = escapeHtml(title);
  const safeLink = escapeHtml(link);
  return `<a class="foam-note-link" title="${safeTitle}" href="${safeLink}" data-href="${safeLink}">${escapeHtml(
    label
  )}</a>`;
};

export default markdownItWikilinkNavigation;

import { URI } from '@foam/core';
import {
  LinkResolver,
  ResolvedLinkRendering,
} from '../preview/wikilink-navigation';

/**
 * Included notes resolve to `#note-<slug>`, or `#note-<slug>--<section-slug>`
 * for a heading target; a block target (`[[note#^id]]`) resolves to the
 * note's anchor. Other notes get `href: null`.
 */
export const createHtmlPageLinkResolver = (
  includedNoteUris: URI[],
  slugFor: (uri: URI) => string
): LinkResolver => {
  const included = new Set(includedNoteUris.map(u => u.toString()));
  return ({ resource, linkFragment }): ResolvedLinkRendering => {
    if (!included.has(resource.uri.toString())) {
      return { href: null };
    }
    const noteAnchor = `note-${slugFor(resource.uri)}`;
    if (!linkFragment || linkFragment.startsWith('#__')) {
      return { href: `#${noteAnchor}` };
    }
    const sectionSlug = linkFragment.replace(/^#/, '');
    return { href: `#${noteAnchor}--${sectionSlug}` };
  };
};

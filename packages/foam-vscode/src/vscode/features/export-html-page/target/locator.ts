import {
  ExportContext,
  PublishLocation,
  PublishLocator,
  URI,
} from '@foam/core';
import { slugForUri } from '../slug';

export interface HtmlPageLocatorOptions {
  /** The directory note slugs are relative to. */
  slugBase: string;
}

/**
 * Notes outside `context.notes` locate to `null`. A note's href is
 * `#note-<slug>`, its `sectionAnchor(s)` is `#note-<slug>--<s>`, and its
 * `sectionId(s)` is the same without the `#`.
 */
export const createHtmlPageLocator = (
  options: HtmlPageLocatorOptions
): PublishLocator => {
  const slugFor = (uri: URI) => slugForUri(uri, options.slugBase);

  return {
    locate(uri: URI, context: ExportContext): PublishLocation | null {
      const isInSet = context.notes.some(n => n.uri.path === uri.path);
      if (!isInSet) return null;

      const slug = slugFor(uri);
      const noteAnchor = `note-${slug}`;
      return {
        href: `#${noteAnchor}`,
        sectionAnchor: (sectionSlug: string) =>
          `#${noteAnchor}--${sectionSlug}`,
        sectionId: (sectionSlug: string) => `${noteAnchor}--${sectionSlug}`,
      };
    },
  };
};

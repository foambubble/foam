import {
  ExportContext,
  LinkRewriteResult,
  MarkdownLink,
  Resource,
  ResolvedLink,
  SourceLinkRewriter,
} from '@foam/core';

/**
 * Links become `[label](target#section)`. Excluded notes and unresolved
 * links are left in place.
 */
export const starlightLinkRewriter: SourceLinkRewriter = {
  rewrite(
    resolved: ResolvedLink,
    note: Resource,
    _context: ExportContext
  ): LinkRewriteResult {
    const { original: link } = resolved;
    const analyzed = MarkdownLink.analyzeLink(link);

    if (resolved.resolution.kind === 'unresolved') {
      return { kind: 'leave' };
    }
    if (resolved.resolution.kind === 'excluded') {
      return { kind: 'leave' };
    }
    if (resolved.resolution.kind === 'in-set') {
      const { targetResource, location } = resolved.resolution;
      const target = targetResource.uri.isEqual(note.uri) ? '' : location.href;
      return {
        kind: 'edit',
        edit: MarkdownLink.createUpdateLinkEdit(link, {
          type: 'link',
          target,
          section: resolved.section,
          alias: analyzed.alias || targetResource.title,
        }),
      };
    }
    const { targetResource, assetResolution } = resolved.resolution;
    if (assetResolution.kind !== 'file') {
      return { kind: 'leave' };
    }
    return {
      kind: 'edit',
      edit: MarkdownLink.createUpdateLinkEdit(link, {
        type: 'link',
        target: `/${assetResolution.outputPath}`,
        section: resolved.section,
        alias:
          analyzed.alias ||
          targetResource.title ||
          targetResource.uri.getBasename(),
      }),
    };
  },
};

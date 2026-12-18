import {
  ExportContext,
  LinkRewriteResult,
  Resource,
  ResolvedLink,
  SourceLinkRewriter,
} from '@foam/core';

export const htmlPageLinkRewriter: SourceLinkRewriter = {
  rewrite(
    _resolved: ResolvedLink,
    _note: Resource,
    _context: ExportContext
  ): LinkRewriteResult {
    return { kind: 'leave' };
  },
};

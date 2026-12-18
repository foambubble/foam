/*global markdownit:readonly*/

import { toSlug, URI, FoamWorkspace, Resource } from '@foam/core';

/**
 * A string replaces the href of a markdown link to the attachment; `null`
 * drops the anchor and renders its label as plain text.
 */
export type AttachmentHrefResolver = (uri: URI) => string | null;

export interface MarkdownLinkAnchorsOptions {
  workspace: FoamWorkspace;
  /** The note relative links resolve against, read for every link. */
  getCurrentNoteUri: () => URI | null;
  /** `null` when the note isn't in the report. */
  reportSlug: (uri: URI) => string | null;
  /** When omitted, links to attachments keep their href. */
  attachmentHref?: AttachmentHrefResolver;
}

/**
 * Installs `link_open` / `link_close` renderer overrides for markdown links
 * `[label](href)`:
 *
 *   - note in the report → `<a class="foam-note-link" href="#note-<slug>">`,
 *     with `--<section>` appended when the link has a `#fragment`.
 *   - note not in the report → the label as plain text.
 *   - attachment → see `attachmentHref`.
 *   - anything else (URLs with a scheme, fragment-only links, unknown paths)
 *     → untouched.
 */
export function installMarkdownLinkAnchors(
  md: markdownit,
  options: MarkdownLinkAnchorsOptions
): void {
  const { workspace, getCurrentNoteUri, reportSlug, attachmentHref } = options;

  const defaultOpen = (
    tokens: any,
    idx: any,
    opts: any,
    _env: any,
    self: any
  ) => self.renderToken(tokens, idx, opts);
  const defaultClose = defaultOpen;
  const originalOpen = md.renderer.rules.link_open ?? defaultOpen;
  const originalClose = md.renderer.rules.link_close ?? defaultClose;

  const suppressionStack: boolean[] = [];

  md.renderer.rules.link_open = function (
    tokens: any,
    idx: any,
    opts: any,
    env: any,
    self: any
  ) {
    const token = tokens[idx];
    const href: string = token.attrGet('href') ?? '';

    if (!shouldConsider(href)) {
      suppressionStack.push(false);
      return originalOpen(tokens, idx, opts, env, self);
    }

    const fromUri = getCurrentNoteUri();
    if (!fromUri) {
      suppressionStack.push(false);
      return originalOpen(tokens, idx, opts, env, self);
    }

    const { resource, fragment } = resolveLinkTarget(workspace, fromUri, href);
    if (!resource) {
      suppressionStack.push(false);
      return originalOpen(tokens, idx, opts, env, self);
    }

    if (resource.type === 'note') {
      const slug = reportSlug(resource.uri);
      if (!slug) {
        suppressionStack.push(true);
        return '';
      }
      const sectionPart = fragment ? `--${toSlug(fragment)}` : '';
      const newHref = `#note-${slug}${sectionPart}`;
      token.attrSet('href', newHref);
      addClass(token, 'foam-note-link');
      setOrPushAttr(token, 'data-href', newHref);
      suppressionStack.push(false);
      return originalOpen(tokens, idx, opts, env, self);
    }

    if (attachmentHref) {
      const newHref = attachmentHref(resource.uri);
      if (newHref === null) {
        suppressionStack.push(true);
        return '';
      }
      token.attrSet('href', newHref);
      setOrPushAttr(token, 'data-href', newHref);
    }
    suppressionStack.push(false);
    return originalOpen(tokens, idx, opts, env, self);
  };

  md.renderer.rules.link_close = function (
    tokens: any,
    idx: any,
    opts: any,
    env: any,
    self: any
  ) {
    const suppress =
      suppressionStack.length > 0 ? suppressionStack.pop() : false;
    if (suppress) return '';
    return originalClose(tokens, idx, opts, env, self);
  };
}

function shouldConsider(href: string): boolean {
  if (!href) return false;
  if (href.startsWith('#')) return false;
  if (href.startsWith('//')) return false;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(href)) return false;
  return true;
}

function resolveLinkTarget(
  workspace: FoamWorkspace,
  fromUri: URI,
  href: string
): { resource: Resource | null; fragment: string } {
  const hashAt = href.indexOf('#');
  const target = hashAt === -1 ? href : href.slice(0, hashAt);
  const fragment = hashAt === -1 ? '' : href.slice(hashAt + 1);
  if (!target) return { resource: null, fragment };

  let decoded = target;
  try {
    decoded = decodeURIComponent(target);
  } catch {}

  const found =
    workspace.find(asRelativePath(decoded), fromUri) ??
    workspace.find(asRelativePath(target), fromUri);
  return { resource: found, fragment };
}

function asRelativePath(path: string): string {
  if (path.startsWith('./') || path.startsWith('../') || path.startsWith('/')) {
    return path;
  }
  return './' + path;
}

function addClass(token: any, cls: string): void {
  const existing = token.attrGet('class');
  if (!existing) {
    token.attrSet('class', cls);
    return;
  }
  if (existing.split(/\s+/).includes(cls)) return;
  token.attrSet('class', `${existing} ${cls}`);
}

function setOrPushAttr(token: any, name: string, value: string): void {
  const idx = token.attrIndex(name);
  if (idx < 0) {
    token.attrPush([name, value]);
  } else {
    token.attrs[idx][1] = value;
  }
}

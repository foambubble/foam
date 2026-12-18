/*global markdownit:readonly*/

import { toSlug } from '@foam/core';

/**
 * Installs renderer overrides that give a heading without an id the id
 * `note-<noteSlug>--<slug(heading text)>`, and rewrite each `id` in raw HTML to
 * `note-<noteSlug>--<slug(id)>`. `getCurrentNoteSlug` is called on every
 * render; `null` leaves ids untouched.
 */
export function installIdScoping(
  md: markdownit,
  getCurrentNoteSlug: () => string | null
): void {
  installHeadingIds(md, getCurrentNoteSlug);
  installRawHtmlIdRewrite(md, getCurrentNoteSlug);
}

function installHeadingIds(
  md: markdownit,
  getCurrentNoteSlug: () => string | null
): void {
  const original =
    md.renderer.rules.heading_open ??
    function (tokens: any, idx: any, options: any, _env: any, self: any) {
      return self.renderToken(tokens, idx, options);
    };

  md.renderer.rules.heading_open = function (
    tokens: any,
    idx: any,
    options: any,
    env: any,
    self: any
  ) {
    const noteSlug = getCurrentNoteSlug();
    if (!noteSlug) {
      return original(tokens, idx, options, env, self);
    }
    const inline = tokens[idx + 1];
    const headingText: string =
      inline && typeof inline.content === 'string' ? inline.content : '';
    if (!headingText.trim()) {
      return original(tokens, idx, options, env, self);
    }
    const id = `note-${noteSlug}--${toSlug(headingText)}`;
    const token = tokens[idx];
    if (!token.attrGet('id')) {
      token.attrSet('id', id);
    }
    return original(tokens, idx, options, env, self);
  };
}

const ID_ATTR_RE = /\bid=("|')([^"']+)\1/g;

function installRawHtmlIdRewrite(
  md: markdownit,
  getCurrentNoteSlug: () => string | null
): void {
  const rewriteRuleFor = (kind: 'html_inline' | 'html_block') => {
    const original =
      md.renderer.rules[kind] ??
      function (tokens: any, idx: any, options: any, _env: any, self: any) {
        return self.renderToken(tokens, idx, options);
      };
    md.renderer.rules[kind] = function (
      tokens: any,
      idx: any,
      options: any,
      env: any,
      self: any
    ) {
      const noteSlug = getCurrentNoteSlug();
      if (!noteSlug) {
        return original(tokens, idx, options, env, self);
      }
      const token = tokens[idx];
      const content: string = token.content ?? '';
      if (!content || !ID_ATTR_RE.test(content)) {
        ID_ATTR_RE.lastIndex = 0;
        return original(tokens, idx, options, env, self);
      }
      ID_ATTR_RE.lastIndex = 0;
      token.content = content.replace(
        ID_ATTR_RE,
        (_match, quote, value) =>
          `id=${quote}note-${noteSlug}--${toSlug(value)}${quote}`
      );
      return original(tokens, idx, options, env, self);
    };
  };
  rewriteRuleFor('html_inline');
  rewriteRuleFor('html_block');
}

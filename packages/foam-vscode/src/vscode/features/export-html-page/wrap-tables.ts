/*global markdownit:readonly*/

/**
 * Wraps each markdown table in `<div class="report-table-wrap">`. Tables a
 * foam-query fence emits are not table tokens, so they stay unwrapped.
 */
export function installTableWrapping(md: markdownit): void {
  const wrapOpen = '<div class="report-table-wrap">';
  const wrapClose = '</div>';

  const originalOpen =
    md.renderer.rules.table_open ??
    function (tokens: any, idx: any, opts: any, _env: any, self: any) {
      return self.renderToken(tokens, idx, opts);
    };
  const originalClose =
    md.renderer.rules.table_close ??
    function (tokens: any, idx: any, opts: any, _env: any, self: any) {
      return self.renderToken(tokens, idx, opts);
    };

  md.renderer.rules.table_open = function (tokens, idx, opts, env, self) {
    return wrapOpen + originalOpen(tokens, idx, opts, env, self);
  };
  md.renderer.rules.table_close = function (tokens, idx, opts, env, self) {
    return originalClose(tokens, idx, opts, env, self) + wrapClose;
  };
}

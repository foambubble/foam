import {
  QueryDescriptor,
  ResourceView,
  requiresSource,
  DEFAULT_SELECT,
  DEFAULT_LIST_SELECT,
  SelectEntry,
  SelectInput,
  normalizeSelectEntry,
} from '.';
import { RenderContext } from './render-context';
import { URI } from '../model/uri';

export interface MarkdownRenderOptions {
  /** The resource the markdown came from. */
  sourceUri?: URI;
}

/** Without one, query renderers show markdown cells as escaped text. */
export type MarkdownRenderer = (
  markdown: string,
  opts?: MarkdownRenderOptions
) => string;

/**
 * The `href` for a link to `uri`, fragment included; null renders the link's
 * title as plain text.
 */
export type ToHref = (uri: URI) => string | null;

function renderCell(
  field: string,
  value: unknown,
  row: ResourceView,
  renderMarkdown?: MarkdownRenderer,
  context?: RenderContext
): string {
  if (value == null) return '';
  if (renderMarkdown && requiresSource(field)) {
    const sourceUri = row.uri;
    const entered = context ? context.enter(sourceUri) : false;
    if (context && !entered) {
      return `<span class="foam-query-cycle">cycle: <code>${escapeHtml(
        sourceUri.path
      )}</code></span>`;
    }
    try {
      return renderMarkdown(String(value), { sourceUri });
    } finally {
      if (entered) context!.exit(sourceUri);
    }
  }
  if (Array.isArray(value)) return escapeHtml(value.join(', '));
  return escapeHtml(String(value));
}

export function escapeHtml(text: string): string {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * An anchor titled `title` whose href is what `toHref` returns, HTML-escaped
 * but otherwise unchanged; `title` as escaped plain text when `toHref`
 * returns null or throws.
 */
export function noteLink(title: string, uri: URI, toHref: ToHref): string {
  let href: string | null;
  try {
    href = toHref(uri);
  } catch {
    href = null;
  }
  if (href === null) {
    return escapeHtml(title);
  }
  const safeHref = escapeHtml(href);
  return `<a class="foam-note-link" title="${escapeHtml(
    title
  )}" href="${safeHref}" data-href="${safeHref}">${escapeHtml(title)}</a>`;
}

function titleText(value: unknown, uriPath: string): string {
  if (value != null && String(value).length > 0) return String(value);
  const basename = uriPath.split('/').filter(Boolean).pop();
  return basename && basename.length > 0 ? basename : '<untitled>';
}

function cellValue(
  entry: SelectEntry,
  value: unknown,
  row: ResourceView,
  toHref: ToHref,
  renderMarkdown?: MarkdownRenderer,
  context?: RenderContext
): string {
  if (entry.link) {
    const text =
      entry.field === 'title' || value == null || String(value).length === 0
        ? titleText(value, row.uri.path)
        : String(value);
    return noteLink(text, row.uri, toHref);
  }
  return renderCell(entry.field, value, row, renderMarkdown, context);
}

/**
 * What a query renderer produced:
 * - `'table'` / `'list'` / `'count'`: results in that format.
 * - `'empty'`: the placeholder for an empty result set.
 * - `'unknown'`: anything else, such as a script's output or a placeholder
 *   for an invalid query.
 */
export type QueryResultShape = 'table' | 'list' | 'count' | 'empty' | 'unknown';

export interface QueryRender {
  html: string;
  shape: QueryResultShape;
}

/**
 * Fired after a `foam-query` or `foam-query-js` fence is rendered. `html`
 * includes any `foam-query-warning` block; `shape` describes the result, not
 * the warnings.
 */
export interface FoamQueryRenderEvent {
  info: 'foam-query' | 'foam-query-js';
  html: string;
  /** `'error'` when rendering threw. */
  shape: QueryResultShape | 'error';
}

const EMPTY_RESULT: QueryRender = {
  html: '<p class="foam-query-empty">No results</p>',
  shape: 'empty',
};

export function renderList(
  results: ResourceView[],
  fields: SelectInput[],
  toHref: ToHref,
  renderMarkdown?: MarkdownRenderer,
  context?: RenderContext
): QueryRender {
  if (results.length === 0) {
    return EMPTY_RESULT;
  }
  const entries = fields.map(normalizeSelectEntry);
  const items = results
    .map(r => {
      const parts = entries
        .map(entry =>
          cellValue(entry, r[entry.field], r, toHref, renderMarkdown, context)
        )
        .filter(Boolean);
      return parts.length > 0 ? `<li>${parts.join(' · ')}</li>` : null;
    })
    .filter((item): item is string => item !== null)
    .join('\n');
  if (items.length === 0) {
    return EMPTY_RESULT;
  }
  return {
    html: `<ul class="foam-query-results">\n${items}\n</ul>`,
    shape: 'list',
  };
}

export function renderTable(
  results: ResourceView[],
  fields: SelectInput[],
  toHref: ToHref,
  renderMarkdown?: MarkdownRenderer,
  context?: RenderContext
): QueryRender {
  if (results.length === 0) {
    return EMPTY_RESULT;
  }
  const entries = fields.map(normalizeSelectEntry);
  const headers = entries.map(e => `<th>${escapeHtml(e.label)}</th>`).join('');
  const rows = results
    .map(r => {
      const cells = entries
        .map(
          entry =>
            `<td>${cellValue(
              entry,
              r[entry.field],
              r,
              toHref,
              renderMarkdown,
              context
            )}</td>`
        )
        .join('');
      return `<tr>${cells}</tr>`;
    })
    .join('\n');
  return {
    html:
      `<table class="foam-query-results">\n` +
      `<thead><tr>${headers}</tr></thead>\n` +
      `<tbody>\n${rows}\n</tbody>\n` +
      `</table>`,
    shape: 'table',
  };
}

export function renderCount(results: ResourceView[]): QueryRender {
  const n = results.length;
  return {
    html: `<span class="foam-query-results">${n} note${
      n === 1 ? '' : 's'
    }</span>`,
    shape: 'count',
  };
}

/**
 * Renders `results` in `descriptor.format`; without one, as a table when
 * more than one field is selected, otherwise as a list.
 */
export function renderResults(
  results: ResourceView[],
  descriptor: QueryDescriptor,
  toHref: ToHref,
  renderMarkdown?: MarkdownRenderer,
  context?: RenderContext
): QueryRender {
  const format =
    descriptor.format ??
    (descriptor.select && descriptor.select.length > 1 ? 'table' : 'list');
  switch (format) {
    case 'table':
      return renderTable(
        results,
        descriptor.select ?? DEFAULT_SELECT,
        toHref,
        renderMarkdown,
        context
      );
    case 'count':
      return renderCount(results);
    default:
      return renderList(
        results,
        descriptor.select ?? DEFAULT_LIST_SELECT,
        toHref,
        renderMarkdown,
        context
      );
  }
}

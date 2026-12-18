import jexl from 'jexl';
import safeRegex from 'safe-regex2';
import { Resource } from '../model/note';
import { FoamWorkspace } from '../model/workspace';
import { FoamGraph } from '../model/graph';
import { Logger } from '../utils/log';
import { URI } from '../model/uri';
import { stripFrontMatter, stripFrontMatterAndTitle } from '../utils/md';
import { getDirectory, getExtension, getName } from '../utils/path';

const queryJexl = new jexl.Jexl();
queryJexl.addTransform('length', (v: unknown) =>
  v == null ? 0 : (v as { length: number }).length
);
queryJexl.addTransform('lower', (v: unknown) => String(v).toLowerCase());
queryJexl.addTransform('upper', (v: unknown) => String(v).toUpperCase());

/**
 * Compiles a user-supplied `pattern`, or returns a user-facing warning,
 * prefixed by `source`, when it is invalid or could backtrack
 * catastrophically. Logs nothing.
 */
export function tryBuildUserRegex(
  pattern: string,
  source: string,
  flags?: string
): { regex: RegExp } | { warning: string } {
  if (!safeRegex(pattern)) {
    return {
      warning: `${source}: pattern rejected as potentially catastrophic: "${pattern}"`,
    };
  }
  try {
    return { regex: new RegExp(pattern, flags) };
  } catch (e) {
    return { warning: `${source}: invalid regex "${pattern}": ${e}` };
  }
}

export type QueryFilter =
  | string // shorthand: "#tag", "[[note-id]]", "*", "/regex/"
  | {
      tag?: string;
      type?: string;
      path?: string; // regex
      title?: string; // regex
      links_to?: string | URI; // note identifier or URI — this resource has an outbound link to it
      links_from?: string | URI; // note identifier or URI — this resource is linked from it
      jexl?: string; // Jexl expression evaluated against `{ resource }`
      and?: QueryFilter[];
      or?: QueryFilter[];
      not?: QueryFilter;
    };

const SECTION_FIELD_RE = /^section\[([^\]]+)\]$/;

export type SelectInput =
  string | { field: string; label?: string; link?: boolean };
export type SelectEntry = { field: string; label: string; link: boolean };

export interface QueryDescriptor {
  filter?: QueryFilter;
  select?: SelectInput[];
  sort?: string; // "field [ASC|DESC]"
  limit?: number;
  offset?: number;
  format?: 'table' | 'list' | 'count';
}

const PROPERTIES_PREFIX_RE = /^properties\.(.+)$/;

export function beautifyFieldLabel(field: string): string {
  const section = SECTION_FIELD_RE.exec(field);
  if (section) return section[1];
  const property = PROPERTIES_PREFIX_RE.exec(field);
  if (property) return property[1];
  return field;
}

function defaultLinkFor(field: string): boolean {
  return field === 'title';
}

export function normalizeSelectEntry(input: SelectInput): SelectEntry {
  if (typeof input === 'string') {
    return {
      field: input,
      label: beautifyFieldLabel(input),
      link: defaultLinkFor(input),
    };
  }
  return {
    field: input.field,
    label: input.label ?? beautifyFieldLabel(input.field),
    link: input.link ?? defaultLinkFor(input.field),
  };
}

/**
 * A query result row: `uri` is always there, whatever `select` says; the
 * other keys are the selected fields.
 */
export type ResourceView = { uri: URI } & Record<string, unknown>;

export const DEFAULT_SELECT: SelectEntry[] = [
  { field: 'title', label: 'title', link: true },
  { field: 'path', label: 'path', link: false },
];
export const DEFAULT_LIST_SELECT: SelectEntry[] = [
  { field: 'title', label: 'title', link: true },
];

type Predicate = (r: Resource) => boolean;

/**
 * `warnings` holds a plain-text, user-facing message for each problem found
 * while parsing; it is empty when the filter parsed cleanly.
 */
export interface FilterResult {
  predicate: Predicate;
  warnings: string[];
}

export interface QueryExecutionResult {
  results: ResourceView[];
  warnings: string[];
}

function makeExpressionContext(
  r: Resource,
  graph: FoamGraph,
  workspace: FoamWorkspace
) {
  return {
    ...r,
    path: workspace.relativePath(r.uri),
    tags: r.tags.map(t => t.label),
    backlinks: graph.getBacklinks(r.uri),
    outlinks: graph.getLinks(r.uri),
  };
}

const FILTER_FIELDS: ReadonlySet<string> = new Set<
  keyof Exclude<QueryFilter, string>
>([
  'tag',
  'type',
  'path',
  'title',
  'links_to',
  'links_from',
  'jexl',
  'and',
  'or',
  'not',
]);

function warn(message: string): string {
  Logger.warn(`[Query] ${message}`);
  return message;
}

export function parseFilter(
  filter: QueryFilter | undefined,
  workspace: FoamWorkspace,
  graph: FoamGraph
): FilterResult {
  if (filter === undefined) return { predicate: () => true, warnings: [] };

  if (typeof filter === 'string') {
    return parseShorthand(filter, workspace, graph);
  }

  const predicates: Predicate[] = [];
  const warnings: string[] = [];

  for (const key of Object.keys(filter)) {
    if (!FILTER_FIELDS.has(key)) {
      warnings.push(
        warn(
          key === 'expression'
            ? 'the `expression` filter field was removed; use `jexl` instead'
            : `unknown filter field \`${key}\``
        )
      );
      predicates.push(() => false);
    }
  }

  if (filter.tag !== undefined) {
    const label = filter.tag.startsWith('#') ? filter.tag.slice(1) : filter.tag;
    predicates.push(r => r.tags.some(t => t.label === label));
  }

  if (filter.type !== undefined) {
    const type = filter.type;
    predicates.push(r => r.type === type);
  }

  if (filter.path !== undefined) {
    const built = tryBuildUserRegex(filter.path, 'path filter');
    if ('regex' in built) {
      const re = built.regex;
      predicates.push(r => re.test(workspace.relativePath(r.uri)));
    } else {
      warnings.push(warn(built.warning));
      predicates.push(() => false);
    }
  }

  if (filter.title !== undefined) {
    const built = tryBuildUserRegex(filter.title, 'title filter');
    if ('regex' in built) {
      const re = built.regex;
      predicates.push(r => re.test(r.title));
    } else {
      warnings.push(warn(built.warning));
      predicates.push(() => false);
    }
  }

  if (filter.links_to !== undefined) {
    const target = workspace.find(filter.links_to);
    if (!target) {
      warnings.push(
        warn(`links_to: "${filter.links_to}" not found in workspace`)
      );
      predicates.push(() => false);
    } else {
      const targetPath = target.uri.path;
      predicates.push(r =>
        graph.getLinks(r.uri).some(c => c.target.path === targetPath)
      );
    }
  }

  if (filter.links_from !== undefined) {
    const source = workspace.find(filter.links_from);
    if (!source) {
      warnings.push(
        warn(`links_from: "${filter.links_from}" not found in workspace`)
      );
      predicates.push(() => false);
    } else {
      const sourcePath = source.uri.path;
      predicates.push(r =>
        graph.getBacklinks(r.uri).some(c => c.source.path === sourcePath)
      );
    }
  }

  if (filter.jexl !== undefined) {
    let compiled: ReturnType<typeof queryJexl.compile> | undefined;
    try {
      compiled = queryJexl.compile(filter.jexl);
    } catch (e) {
      warnings.push(warn(`jexl compile error: ${e}`));
    }
    if (compiled === undefined) {
      predicates.push(() => false);
    } else {
      const expr = compiled;
      predicates.push(r => {
        try {
          return Boolean(
            expr.evalSync({
              resource: makeExpressionContext(r, graph, workspace),
            })
          );
        } catch (e) {
          Logger.warn(`[Query] jexl runtime error: ${e}`);
          return false;
        }
      });
    }
  }

  if (filter.and !== undefined) {
    const subs = filter.and.map(f => parseFilter(f, workspace, graph));
    subs.forEach(s => warnings.push(...s.warnings));
    predicates.push(r => subs.every(s => s.predicate(r)));
  }

  if (filter.or !== undefined) {
    const subs = filter.or.map(f => parseFilter(f, workspace, graph));
    subs.forEach(s => warnings.push(...s.warnings));
    predicates.push(r => subs.some(s => s.predicate(r)));
  }

  if (filter.not !== undefined) {
    const sub = parseFilter(filter.not, workspace, graph);
    warnings.push(...sub.warnings);
    predicates.push(r => !sub.predicate(r));
  }

  const predicate: Predicate =
    predicates.length === 0 ? () => true : r => predicates.every(p => p(r));
  return { predicate, warnings };
}

function parseShorthand(
  filter: string,
  workspace: FoamWorkspace,
  graph: FoamGraph
): FilterResult {
  if (filter === '*' || filter === '') {
    return { predicate: () => true, warnings: [] };
  }

  if (filter.startsWith('#')) {
    const label = filter.slice(1);
    return {
      predicate: r => r.tags.some(t => t.label === label),
      warnings: [],
    };
  }

  if (filter.startsWith('[[') && filter.endsWith(']]')) {
    const identifier = filter.slice(2, -2);
    const target = workspace.find(identifier);
    if (!target) {
      return {
        predicate: () => false,
        warnings: [warn(`[[${identifier}]] not found in workspace`)],
      };
    }
    const targetPath = target.uri.path;
    return {
      predicate: r =>
        graph.getLinks(r.uri).some(c => c.target.path === targetPath) ||
        graph.getBacklinks(r.uri).some(c => c.source.path === targetPath),
      warnings: [],
    };
  }

  if (filter.startsWith('/') && filter.endsWith('/') && filter.length > 2) {
    const built = tryBuildUserRegex(filter.slice(1, -1), 'shorthand /regex/');
    if ('regex' in built) {
      const re = built.regex;
      return {
        predicate: r => re.test(workspace.relativePath(r.uri)),
        warnings: [],
      };
    }
    return {
      predicate: () => false,
      warnings: [warn(built.warning)],
    };
  }

  return {
    predicate: () => true,
    warnings: [warn(`unrecognized shorthand filter: "${filter}"`)],
  };
}

/**
 * Returns the raw markdown source of a resource. Without a reader, the fields
 * {@link requiresSource} names resolve to `undefined`.
 */
export type SourceReader = (uri: URI) => string | null | undefined;

/**
 * Whether `field` is derived from the resource's source text (`body`,
 * `content`, `section[Label]`), so it needs a {@link SourceReader} and
 * renders as markdown rather than as escaped text.
 */
export function requiresSource(field: string): boolean {
  return (
    field === 'body' || field === 'content' || SECTION_FIELD_RE.test(field)
  );
}

function getSectionContent(
  r: Resource,
  source: string,
  label: string
): string | undefined {
  const section = r.sections.find(s => s.label === label);
  if (!section) return undefined;
  const lines = source.split(/\r?\n/);
  return lines
    .slice(section.headingRange.end.line + 1, section.range.end.line)
    .join('\n');
}

function buildFullView(
  r: Resource,
  graph: FoamGraph,
  workspace: FoamWorkspace
): Record<string, unknown> {
  const relPath = workspace.relativePath(r.uri);
  return {
    title: r.title,
    path: relPath,
    filename: getName(r.uri.path),
    folder: getDirectory(relPath),
    extension: getExtension(r.uri.path),
    type: r.type,
    tags: r.tags.map(t => t.label),
    aliases: r.aliases.map(a => a.title),
    links: r.links,
    sections: r.sections.map(s => s.label),
    blocks: r.blocks,
    properties: r.properties,
    'backlink-count': graph.getBacklinks(r.uri).length,
    'outlink-count': graph.getLinks(r.uri).length,
  };
}

function resolveField(
  r: Resource,
  full: Record<string, unknown>,
  field: string,
  getSource: () => string | undefined
): unknown {
  if (field === 'body') {
    const src = getSource();
    return src === undefined ? undefined : stripFrontMatter(src);
  }
  if (field === 'content') {
    const src = getSource();
    return src === undefined
      ? undefined
      : stripFrontMatterAndTitle(src, r.sections);
  }
  const sectionMatch = SECTION_FIELD_RE.exec(field);
  if (sectionMatch) {
    const src = getSource();
    if (src === undefined) return undefined;
    return getSectionContent(r, src, sectionMatch[1]);
  }
  const dot = field.indexOf('.');
  if (dot === -1) return full[field];
  const parent = full[field.slice(0, dot)];
  if (parent == null || typeof parent !== 'object') return undefined;
  return (parent as Record<string, unknown>)[field.slice(dot + 1)];
}

function projectResource(
  r: Resource,
  graph: FoamGraph,
  workspace: FoamWorkspace,
  fields: string[],
  readSource?: SourceReader
): ResourceView {
  const full = buildFullView(r, graph, workspace);
  const needsSource = fields.some(requiresSource);
  let cached: string | undefined;
  let cacheLoaded = false;
  const getSource = (): string | undefined => {
    if (!needsSource || !readSource) return undefined;
    if (!cacheLoaded) {
      const raw = readSource(r.uri);
      cached = raw == null ? undefined : raw;
      cacheLoaded = true;
    }
    return cached;
  };
  const projected: ResourceView = { uri: r.uri };
  for (const f of fields) {
    projected[f] = resolveField(r, full, f, getSource);
  }
  return projected;
}

function compareValues(a: unknown, b: unknown): number {
  if (a === undefined && b === undefined) return 0;
  if (a === undefined) return 1;
  if (b === undefined) return -1;
  if (a instanceof Date && b instanceof Date) return a.getTime() - b.getTime();
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b));
}

function parseSortDescriptor(sort: string): {
  field: string;
  direction: 'asc' | 'desc';
} {
  const parts = sort.trim().split(/\s+/);
  return {
    field: parts[0],
    direction: parts[1]?.toUpperCase() === 'DESC' ? 'desc' : 'asc',
  };
}

export const ALL_QUERY_FIELDS = [
  'title',
  'path',
  'filename',
  'folder',
  'extension',
  'type',
  'tags',
  'aliases',
  'sections',
  'blocks',
  'properties',
  'backlink-count',
  'outlink-count',
];

export class QueryResult {
  private _descriptor: QueryDescriptor;
  private _jsPredicates: Array<(r: ResourceView) => boolean> = [];

  constructor(
    private readonly workspace: FoamWorkspace,
    private readonly graph: FoamGraph,
    filter?: QueryFilter,
    private readonly readSource?: SourceReader
  ) {
    this._descriptor = { filter };
  }

  get descriptor(): QueryDescriptor {
    return this._descriptor;
  }

  private clone(): QueryResult {
    const c = new QueryResult(
      this.workspace,
      this.graph,
      this._descriptor.filter,
      this.readSource
    );
    c._descriptor = { ...this._descriptor };
    c._jsPredicates = [...this._jsPredicates];
    return c;
  }

  /** Add a JS predicate applied after the base filter. */
  where(predicate: (r: ResourceView) => boolean): QueryResult {
    const c = this.clone();
    c._jsPredicates = [...c._jsPredicates, predicate];
    return c;
  }

  sortBy(field: string, direction: 'asc' | 'desc' = 'asc'): QueryResult {
    const c = this.clone();
    c._descriptor = {
      ...c._descriptor,
      sort: `${field} ${direction.toUpperCase()}`,
    };
    return c;
  }

  limit(n: number): QueryResult {
    const c = this.clone();
    c._descriptor = { ...c._descriptor, limit: n };
    return c;
  }

  offset(n: number): QueryResult {
    const c = this.clone();
    c._descriptor = { ...c._descriptor, offset: n };
    return c;
  }

  select(fields: SelectInput[]): QueryResult {
    const c = this.clone();
    c._descriptor = {
      ...c._descriptor,
      select: fields.map(normalizeSelectEntry),
    };
    return c;
  }

  format(f: 'table' | 'list' | 'count'): QueryResult {
    const c = this.clone();
    c._descriptor = { ...c._descriptor, format: f };
    return c;
  }

  toArray(): ResourceView[] {
    const userSelect = (this._descriptor.select ?? DEFAULT_SELECT).map(
      normalizeSelectEntry
    );
    const userFields = userSelect.map(e => e.field);

    if (this._jsPredicates.length === 0) {
      return executeQuery(
        {
          filter: this._descriptor.filter,
          select: userSelect,
          sort: this._descriptor.sort,
          offset: this._descriptor.offset,
          limit: this._descriptor.limit,
        },
        this.workspace,
        this.graph,
        { readSource: this.readSource }
      ).results;
    }

    const sourceDerived = userFields.filter(requiresSource);
    const fullSelect: SelectEntry[] = [
      ...ALL_QUERY_FIELDS.map(f => normalizeSelectEntry(f)),
      ...sourceDerived.map(f => normalizeSelectEntry(f)),
    ];
    let results = executeQuery(
      {
        filter: this._descriptor.filter,
        select: fullSelect,
      },
      this.workspace,
      this.graph,
      { readSource: this.readSource }
    ).results;

    for (const pred of this._jsPredicates) {
      try {
        results = results.filter(pred);
      } catch (e) {
        Logger.warn(`[foam-query] JS predicate error: ${e}`);
      }
    }

    if (this._descriptor.sort) {
      const { field, direction } = parseSortDescriptor(this._descriptor.sort);
      results = [...results].sort((a, b) => {
        const cmp = compareValues(a[field], b[field]);
        return direction === 'desc' ? -cmp : cmp;
      });
    }

    const offsetN = this._descriptor.offset ?? 0;
    if (offsetN > 0) results = results.slice(offsetN);
    if (this._descriptor.limit !== undefined)
      results = results.slice(0, this._descriptor.limit);

    return results.map(r => {
      const view: ResourceView = { uri: r.uri };
      for (const f of userFields) view[f] = r[f];
      return view;
    });
  }
}

export function executeQuery(
  query: QueryDescriptor,
  workspace: FoamWorkspace,
  graph: FoamGraph,
  options: { readSource?: SourceReader } = {}
): QueryExecutionResult {
  const { predicate, warnings } = parseFilter(query.filter, workspace, graph);
  const fields = (query.select ?? DEFAULT_SELECT)
    .map(normalizeSelectEntry)
    .map(e => e.field);

  const cheapFields = fields.filter(f => !requiresSource(f));
  const matched = workspace.list().filter(predicate);

  let slice = matched.map(r =>
    projectResource(r, graph, workspace, cheapFields, undefined)
  );

  if (query.sort) {
    const { field, direction } = parseSortDescriptor(query.sort);
    slice = [...slice].sort((a, b) => {
      const cmp = compareValues(a[field], b[field]);
      return direction === 'desc' ? -cmp : cmp;
    });
  }

  const offset = query.offset ?? 0;
  if (offset > 0) {
    slice = slice.slice(offset);
  }
  if (query.limit !== undefined) {
    slice = slice.slice(0, query.limit);
  }

  const sourceFields = fields.filter(requiresSource);
  if (sourceFields.length === 0) {
    return { results: slice, warnings };
  }

  const byPath = new Map<string, Resource>();
  for (const r of matched) byPath.set(r.uri.path, r);

  const results = slice.map(row => {
    const resource = byPath.get(row.uri.path);
    if (!resource) return row;
    const sourceProjection = projectResource(
      resource,
      graph,
      workspace,
      sourceFields,
      options.readSource
    );
    const merged: ResourceView = { ...row };
    for (const f of sourceFields) merged[f] = sourceProjection[f];
    return merged;
  });

  return { results, warnings };
}

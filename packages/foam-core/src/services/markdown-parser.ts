import { Point, Node, Position as AstPosition } from 'unist';
import unified from 'unified';
import markdownParse from 'remark-parse';
import wikiLinkPlugin from 'remark-wiki-link';
import frontmatterPlugin from 'remark-frontmatter';
import { parse as parseYAML } from 'yaml';
import visit from 'unist-util-visit';
import {
  BlockType,
  Footnote,
  NoteLinkDefinition,
  Resource,
  ResourceLink,
  ResourceParser,
} from '../model/note';
import { Position } from '../model/position';
import { Range } from '../model/range';
import { TaskStatus } from '../model/task';
import { extractHashtags, extractTagsFromProp, hash, isSome } from '../utils';
import { Logger } from '../utils/log';
import { getYAMLKey } from '../utils/md';
import { URI } from '../model/uri';
import { ICache } from '../utils/cache';
import { mathSyntax } from './markdown-math';

export interface ParserPlugin {
  name?: string;
  visit?: (node: Node, note: Resource, noteSource: string) => void;
  onDidInitializeParser?: (parser: unified.Processor) => void;
  onWillParseMarkdown?: (markdown: string) => string;
  onWillVisitTree?: (tree: Node, note: Resource) => void;
  onDidVisitTree?: (tree: Node, note: Resource) => void;
  onDidFindProperties?: (properties: any, note: Resource, node: Node) => void;
}

type Checksum = string;

export interface ParserCacheEntry {
  checksum: Checksum;
  resource: Resource;
}

/**
 * The checksum identifies the text that needs to be parsed and the parser
 * options it is parsed with. If the URI and the checksum have not changed,
 * the cached resource is returned.
 */
export type ParserCache = ICache<URI, ParserCacheEntry>;

/**
 * Called after every `parse`, with the cost of that parse. A cache miss
 * produces exactly one sample.
 */
export type ParseObserver = (sample: ParseSample) => void;

export interface ParseSample {
  uri: URI;
  /** Length of the markdown source, in characters */
  chars: number;
  ms: number;
  cacheHit: boolean;
}

const WIKILINK_REGEX = /^\[\[(?:(?!\[\[|\]\])[^\n])+\]\]/;

/**
 * `remark-wiki-link` pairs a `]]` with the first `[[` it is offered, so an
 * unclosed `[[` reads as a link over the wikilinks that follow it on the line.
 * Rejecting such a candidate leaves the inner `[[` to be offered in turn, and
 * the unclosed one to stay text.
 */
function innermostWikilink(this: unified.Processor) {
  const tokenizers = (this.Parser as any).prototype.inlineTokenizers;
  const wikiLink = tokenizers.wikiLink;
  const tokenizer = function (this: any, eat: any, value: string, silent: any) {
    return WIKILINK_REGEX.test(value)
      ? wikiLink.call(this, eat, value, silent)
      : undefined;
  };
  tokenizer.locator = wikiLink.locator;
  tokenizers.wikiLink = tokenizer;
}

const createProcessor = (math: boolean): unified.Processor => {
  const processor = unified()
    .use(markdownParse, { gfm: true })
    .use(frontmatterPlugin, ['yaml'])
    .use(wikiLinkPlugin, { aliasDivider: '|' })
    .use(innermostWikilink);
  return math ? processor.use(mathSyntax) : processor;
};

const parser = createProcessor(true);

export function getLinkDefinitions(
  markdown: string
): Array<NoteLinkDefinition & { range: Range }> {
  const definitions: Array<NoteLinkDefinition & { range: Range }> = [];
  const tree = parser.parse(markdown);
  visit(tree, node => {
    if (node.type === 'definition') {
      const label: string = (node as any).label ?? '';
      if (label.startsWith('^')) {
        return;
      }
      definitions.push({
        label: (node as any).label,
        url: (node as any).url,
        title: (node as any).title,
        range: astPositionToFoamRange(node.position!),
      });
    }
  });
  return definitions;
}

export function createMarkdownParser(
  extraPlugins: ParserPlugin[] = [],
  cache?: ParserCache,
  onParse?: ParseObserver,
  options: {
    /**
     * Whether `$…$` and `$$…$$` are math, which holds no links or tags.
     * Defaults to true.
     */
    math?: boolean;
  } = {}
): ResourceParser {
  const math = options.math ?? true;
  const processor = createProcessor(math);
  const checksumSuffix = math ? '' : ':no-math';
  const plugins = [
    titlePlugin,
    wikilinkPlugin,
    tagsPlugin,
    tasksPlugin,
    aliasesPlugin,
    sectionsPlugin,
    blocksPlugin,
    ...extraPlugins,
  ];

  for (const plugin of plugins) {
    try {
      plugin.onDidInitializeParser?.(processor);
    } catch (e) {
      handleError(plugin, 'onDidInitializeParser', undefined, e);
    }
  }

  const foamParser: ResourceParser = {
    parse: (uri: URI, markdown: string): Resource => {
      Logger.debug('Parsing:', uri.toString());
      for (const plugin of plugins) {
        try {
          plugin.onWillParseMarkdown?.(markdown);
        } catch (e) {
          handleError(plugin, 'onWillParseMarkdown', uri, e);
        }
      }
      const tree = processor.parse(markdown);

      const note: Resource = {
        uri: uri,
        type: 'note',
        properties: {},
        title: '',
        sections: [],
        blocks: [],
        tags: [],
        aliases: [],
        links: [],
        footnotes: [],
        tasks: [],
      };

      const localDefinitionsByLabel = new Map<string, NoteLinkDefinition>();
      const localDefinitionsByIdentifier = new Map<
        string,
        NoteLinkDefinition
      >();

      for (const plugin of plugins) {
        try {
          plugin.onWillVisitTree?.(tree, note);
        } catch (e) {
          handleError(plugin, 'onWillVisitTree', uri, e);
        }
      }
      visit(tree, node => {
        if (node.type === 'yaml') {
          try {
            const yamlProperties = parseYAML((node as any).value) ?? {};
            note.properties = {
              ...note.properties,
              ...yamlProperties,
            };
            for (const plugin of plugins) {
              try {
                plugin.onDidFindProperties?.(yamlProperties, note, node);
              } catch (e) {
                handleError(plugin, 'onDidFindProperties', uri, e);
              }
            }
          } catch (e) {
            Logger.warn(`Error while parsing YAML for [${uri.toString()}]`, e);
          }
        }

        if (node.type === 'definition') {
          const label: string = (node as any).label ?? '';
          if (label.startsWith('^')) {
            // Footnote definitions ([^label]: text) are parsed as definition
            // nodes by remark-parse
            return;
          }
          const definition: NoteLinkDefinition = {
            label,
            url: (node as any).url,
            title: (node as any).title,
            range: astPositionToFoamRange(node.position!),
          };
          if (!localDefinitionsByLabel.has(label)) {
            localDefinitionsByLabel.set(label, definition);
          }
          const identifier: string = (node as any).identifier ?? label;
          if (!localDefinitionsByIdentifier.has(identifier)) {
            localDefinitionsByIdentifier.set(identifier, definition);
          }
        }

        for (const plugin of plugins) {
          try {
            plugin.visit?.(node, note, markdown);
          } catch (e) {
            handleError(plugin, 'visit', uri, e);
          }
        }
      });
      for (const plugin of plugins) {
        try {
          plugin.onDidVisitTree?.(tree, note);
        } catch (e) {
          handleError(plugin, 'onDidVisitTree', uri, e);
        }
      }

      note.links.forEach(link => {
        if (ResourceLink.isUnresolvedReference(link)) {
          const referenceId = link.definition;
          const definition =
            link.type === 'wikilink'
              ? localDefinitionsByLabel.get(referenceId)
              : localDefinitionsByIdentifier.get(referenceId);

          (link as any).definition = definition || referenceId;

          if (definition && link.type === 'link') {
            const resolvedUri = URI.parse(definition.url, 'tmp');
            if (resolvedUri.scheme !== 'file' && resolvedUri.scheme !== 'tmp') {
              (link as any).type = 'external';
            }
          }
        }
      });

      note.links = note.links.filter(
        link =>
          link.type === 'wikilink' ||
          link.type === 'external' ||
          !ResourceLink.isUnresolvedReference(link)
      );

      // remark-parse v8 does not parse footnotes, and reads consecutive refs
      // like [^1][^2] as a single reference-style link
      const footnoteMap = new Map<string, Footnote>();
      const markdownLines = markdown.split('\n');
      for (let i = 0; i < markdownLines.length; i++) {
        const line = markdownLines[i];
        const defMatch = line.match(FOOTNOTE_DEF_RE);
        if (defMatch) {
          const id = defMatch[1];
          const existing = footnoteMap.get(id);
          if (existing) {
            existing.definitionRange ??= Range.create(i, 0, i, line.length);
          } else {
            footnoteMap.set(id, {
              id,
              definitionRange: Range.create(i, 0, i, line.length),
              references: [],
            });
          }
          continue;
        }
        FOOTNOTE_REF_RE.lastIndex = 0;
        let m: RegExpExecArray | null;
        while ((m = FOOTNOTE_REF_RE.exec(line)) !== null) {
          const id = m[1];
          const ref = Range.create(i, m.index, i, m.index + m[0].length);
          const entry = footnoteMap.get(id);
          if (entry) {
            entry.references.push(ref);
          } else {
            footnoteMap.set(id, {
              id,
              definitionRange: null,
              references: [ref],
            });
          }
        }
      }
      note.footnotes = Array.from(footnoteMap.values());

      Logger.debug('Result:', note);
      return note;
    },
  };

  if (isSome(cache)) {
    return {
      parse: (uri: URI, markdown: string): Resource => {
        const start = performance.now();
        const actualChecksum = hash(markdown) + checksumSuffix;
        const cached = cache.get(uri);
        if (cached && cached.checksum === actualChecksum) {
          onParse?.({
            uri,
            chars: markdown.length,
            ms: performance.now() - start,
            cacheHit: true,
          });
          return cached.resource;
        }
        const resource = foamParser.parse(uri, markdown);
        cache.set(uri, { checksum: actualChecksum, resource });
        onParse?.({
          uri,
          chars: markdown.length,
          ms: performance.now() - start,
          cacheHit: false,
        });
        return resource;
      },
    };
  }
  if (!onParse) {
    return foamParser;
  }
  return {
    parse: (uri: URI, markdown: string): Resource => {
      const start = performance.now();
      const resource = foamParser.parse(uri, markdown);
      onParse({
        uri,
        chars: markdown.length,
        ms: performance.now() - start,
        cacheHit: false,
      });
      return resource;
    },
  };
}

const getTextFromChildren = (root: Node): string => {
  let text = '';
  visit(root, node => {
    if (node.type === 'text' || node.type === 'wikiLink') {
      text = text + ((node as any).value || '');
    }
    if (node.type === 'inlineMath') {
      const { delimiter } = (node as any).data;
      text = text + delimiter + (node as any).value + delimiter;
    }
  });
  return text;
};

function getPropertiesInfoFromYAML(yamlText: string): {
  [key: string]: { key: string; value: string; text: string; line: number };
} {
  const lines = yamlText.split('\n');
  const result: {
    [key: string]: { key: string; value: string; text: string; line: number };
  } = {};
  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const key = getYAMLKey(lines[lineIdx]);
    if (key === undefined) {
      continue;
    }
    let text = lines[lineIdx];
    let j = lineIdx + 1;
    while (j < lines.length && getYAMLKey(lines[j]) === undefined) {
      text += '\n' + lines[j];
      j++;
    }
    const value = text.slice(key.length + 1).trim();
    result[key] = { key, value, text, line: lineIdx };
  }
  return result;
}

const TAG_LABEL_CHAR = /[\p{L}\p{Extended_Pictographic}\p{N}/_-]/u;

const findTagColumnInLine = (line: string, tag: string): number => {
  for (
    let idx = line.indexOf(tag);
    idx >= 0;
    idx = line.indexOf(tag, idx + 1)
  ) {
    const before = idx > 0 ? line[idx - 1] : '';
    const after = idx + tag.length < line.length ? line[idx + tag.length] : '';
    if (!TAG_LABEL_CHAR.test(before) && !TAG_LABEL_CHAR.test(after)) {
      return idx;
    }
  }
  return -1;
};

const tagsPlugin: ParserPlugin = {
  name: 'tags',
  onDidFindProperties: (props, note, node) => {
    if (isSome(props.tags)) {
      const tagPropertyInfo = getPropertiesInfoFromYAML((node as any).value)[
        'tags'
      ];
      if (!isSome(tagPropertyInfo)) {
        return;
      }
      const tagPropertyStartLine =
        node.position!.start.line + tagPropertyInfo.line;
      const tagPropertyLines = tagPropertyInfo.text.split('\n');
      const yamlTags = extractTagsFromProp(props.tags);
      for (const tag of yamlTags) {
        const tagLine = tagPropertyLines.findIndex(
          l => findTagColumnInLine(l, tag) >= 0
        );
        if (tagLine < 0) {
          continue;
        }
        const line = tagPropertyStartLine + tagLine;
        const charStart = findTagColumnInLine(tagPropertyLines[tagLine], tag);
        note.tags.push({
          label: tag,
          range: Range.createFromPosition(
            Position.create(line, charStart),
            Position.create(line, charStart + tag.length)
          ),
        });
      }
    }
  },
  visit: (node, note) => {
    if (node.type === 'text') {
      const text = (node as any).value as string;
      const tags = extractHashtags(text);
      for (const tag of tags) {
        // A text node's value can span several lines (soft breaks)
        const nodeStart = astPointToFoamPosition(node.position!.start);
        const preceding = text.slice(0, tag.offset);
        const lastBreak = preceding.lastIndexOf('\n');
        const lineBreaks = lastBreak < 0 ? 0 : preceding.split('\n').length - 1;
        const start: Position = {
          line: nodeStart.line + lineBreaks,
          character:
            lastBreak < 0
              ? nodeStart.character + tag.offset
              : tag.offset - lastBreak - 1,
        };
        const end: Position = {
          line: start.line,
          character: start.character + tag.label.length + 1,
        };
        note.tags.push({
          label: tag.label,
          range: Range.createFromPosition(start, end),
        });
      }
    }
  },
};

const tasksPlugin: ParserPlugin = {
  name: 'tasks',
  visit: (node, note, noteSource) => {
    const item = node as any;
    const content = item.children?.[0];
    if (
      node.type !== 'listItem' ||
      typeof item.checked !== 'boolean' ||
      content?.position.start.line !== node.position!.start.line
    ) {
      return;
    }
    const opening = noteSource.slice(
      node.position!.start.offset,
      content.position.start.offset
    );
    const text = noteSource
      .slice(content.position.start.offset, content.position.end.offset)
      .split('\r\n')
      .join('\n');
    const start = astPointToFoamPosition(content.position.start);
    const end = astPointToFoamPosition(content.position.end);
    note.tasks.push({
      range: Range.create(
        start.line,
        start.character - (opening.length - opening.lastIndexOf('[')),
        end.line,
        end.character
      ),
      status: item.checked ? TaskStatus.Done : TaskStatus.Open,
      text,
    });
  },
};

let sectionStack: Array<{
  label: string;
  level: number;
  headingRange: Range;
  labelRange: Range;
}> = [];
const sectionsPlugin: ParserPlugin = {
  name: 'section',
  onWillVisitTree: () => {
    sectionStack = [];
  },
  visit: (node, note) => {
    if (node.type === 'heading') {
      const level = (node as any).depth;
      const rawLabel = getTextFromChildren(node);
      const label = rawLabel.replace(/\s\^[a-zA-Z0-9-]+$/, '');
      if (!label || !level) {
        return;
      }
      const headingRange = astPositionToFoamRange(node.position!);
      const start = headingRange.start;
      const children = (node as any).children;
      const labelStart = astPointToFoamPosition(children[0].position.start);
      const labelEnd = astPointToFoamPosition(
        children[children.length - 1].position.end
      );
      const labelRange = Range.create(
        labelStart.line,
        labelStart.character,
        labelEnd.line,
        labelEnd.character - (rawLabel.length - label.length)
      );

      let section = sectionStack.at(-1);
      while (section && section.level >= level) {
        sectionStack.pop();
        note.sections.push({
          label: section.label,
          level: section.level,
          range: Range.createFromPosition(section.headingRange.start, start),
          headingRange: section.headingRange,
          labelRange: section.labelRange,
        });
        section = sectionStack.at(-1);
      }

      sectionStack.push({ label, level, headingRange, labelRange });
    }
  },
  onDidVisitTree: (tree, note) => {
    const end = Position.create(
      astPointToFoamPosition(tree.position!.end).line + 1,
      0
    );
    for (const section of sectionStack.splice(0).reverse()) {
      note.sections.push({
        label: section.label,
        level: section.level,
        range: { start: section.headingRange.start, end },
        headingRange: section.headingRange,
        labelRange: section.labelRange,
      });
    }
    note.sections.sort((a, b) =>
      Position.compareTo(a.range.start, b.range.start)
    );
  },
};

const BLOCK_ANCHOR_REGEX = /(\s)\^([a-zA-Z0-9-]+)$/;
const STANDALONE_BLOCK_ANCHOR_RE = /^\^([a-zA-Z0-9-]+)$/;

const getDirectText = (node: Node): string => {
  if (node.type === 'listItem') {
    const firstPara = (node as any).children?.find(
      (c: any) => c.type === 'paragraph'
    );
    return firstPara ? getTextFromChildren(firstPara) : '';
  }
  return getTextFromChildren(node);
};

const BLOCK_NODE_TYPES: Record<string, BlockType> = {
  paragraph: 'paragraph',
  listItem: 'list-item',
  blockquote: 'blockquote',
  heading: 'heading',
};

const FULL_LINE_SIBLING_TYPES: Record<string, BlockType> = {
  code: 'code',
  table: 'table',
  blockquote: 'blockquote',
};

const blocksPlugin: ParserPlugin = {
  name: 'blocks',
  visit: (node, note, noteSource) => {
    const blockType = BLOCK_NODE_TYPES[node.type];
    if (!blockType) {
      return;
    }
    const text = getDirectText(node);
    const match = BLOCK_ANCHOR_REGEX.exec(text);
    if (!match) {
      return;
    }
    const [, whitespace, id] = match;

    // An own-line ^id after a list item joins its paragraph by lazy
    // continuation
    if (
      whitespace === '\n' &&
      (blockType === 'list-item' || blockType === 'paragraph')
    ) {
      return;
    }

    const startLine = node.position!.start.line - 1;
    if (
      note.blocks.some(b => b.id === id && b.range.start.line === startLine)
    ) {
      return;
    }

    // An own-line ^id joins the blockquote by lazy continuation, so the
    // blockquote's end line is the ^id line
    const pos =
      whitespace === '\n' && blockType === 'blockquote'
        ? {
            ...node.position!,
            end: {
              ...node.position!.end,
              line: node.position!.end.line - 1,
            },
          }
        : node.position!;

    const markerEndPos =
      blockType === 'list-item'
        ? ((node as any).children?.find((c: any) => c.type === 'paragraph')
            ?.position?.end ?? node.position!.end)
        : node.position!.end;

    const markerRange =
      whitespace === '\n' && blockType === 'blockquote'
        ? (() => {
            const markerLine = node.position!.end.line - 1;
            const sourceLine = noteSource.split('\n')[markerLine] ?? '';
            const markerCol = sourceLine.indexOf(`^${id}`);
            const col = markerCol >= 0 ? markerCol : 0;
            return Range.create(
              markerLine,
              col,
              markerLine,
              col + id.length + 1
            );
          })()
        : Range.create(
            markerEndPos.line - 1,
            markerEndPos.column - 1 - (id.length + 1),
            markerEndPos.line - 1,
            markerEndPos.column - 1
          );

    note.blocks.push({
      id,
      type: blockType,
      range: astPositionToFoamRange(pos),
      markerRange,
    });
  },

  onDidVisitTree: (tree, note) => {
    visit(tree, (parentNode: any) => {
      if (!Array.isArray(parentNode.children)) {
        return;
      }
      const children: any[] = parentNode.children;

      for (let i = 0; i < children.length; i++) {
        const current = children[i];

        if (FULL_LINE_SIBLING_TYPES[current.type]) {
          const next = children[i + 1];
          if (
            next?.type === 'paragraph' &&
            next.position.start.line <= current.position.end.line + 2
          ) {
            const nextText = getTextFromChildren(next).trim();
            const idMatch = STANDALONE_BLOCK_ANCHOR_RE.exec(nextText);
            if (idMatch) {
              const id = idMatch[1];
              if (!note.blocks.some(b => b.id === id)) {
                note.blocks.push({
                  id,
                  type: FULL_LINE_SIBLING_TYPES[current.type],
                  range: astPositionToFoamRange(current.position),
                  markerRange: Range.create(
                    next.position.start.line - 1,
                    0,
                    next.position.start.line - 1,
                    id.length + 1
                  ),
                });
              }
            }
          }
        }

        if (current.type === 'list') {
          const items: any[] = current.children ?? [];
          const lastItem = items[items.length - 1];
          if (!lastItem) continue;
          const text = getDirectText(lastItem);
          // An own-line ^id after a list joins its last item by lazy
          // continuation
          const match = /\n\^([a-zA-Z0-9-]+)$/.exec(text);
          if (!match) continue;
          const id = match[1];
          if (note.blocks.some(b => b.id === id)) continue;
          const adjustedPos = {
            ...current.position,
            end: {
              ...current.position.end,
              line: current.position.end.line - 1,
            },
          };
          note.blocks.push({
            id,
            type: 'list',
            range: astPositionToFoamRange(adjustedPos),
            markerRange: Range.create(
              current.position.end.line - 1,
              0,
              current.position.end.line - 1,
              id.length + 1
            ),
          });
        }
      }
    });
  },
};

const titlePlugin: ParserPlugin = {
  name: 'title',
  visit: (node, note) => {
    if (
      note.title === '' &&
      node.type === 'heading' &&
      (node as any).depth === 1
    ) {
      const title = getTextFromChildren(node);
      note.title = title.length > 0 ? title : note.title;
    }
  },
  onDidFindProperties: (props, note) => {
    note.title = props.title?.toString() ?? note.title;
  },
  onDidVisitTree: (tree, note) => {
    if (note.title === '') {
      note.title = note.uri.getName();
    }
  },
};

const aliasesPlugin: ParserPlugin = {
  name: 'aliases',
  onDidFindProperties: (props, note, node) => {
    if (isSome(props.alias)) {
      const aliases = Array.isArray(props.alias)
        ? props.alias
        : props.alias.split(',').map((m: string) => m.trim());
      for (const alias of aliases) {
        note.aliases.push({
          title: alias,
          range: astPositionToFoamRange(node.position!),
        });
      }
    }
  },
};

const wikilinkPlugin: ParserPlugin = {
  name: 'wikilink',
  visit: (node, note, noteSource) => {
    if (node.type === 'wikiLink') {
      const isEmbed =
        noteSource.charAt(node.position!.start.offset! - 1) === '!';

      const literalContent = noteSource.substring(
        isEmbed
          ? node.position!.start.offset! - 1
          : node.position!.start.offset!,
        node.position!.end.offset!
      );

      const range = isEmbed
        ? Range.create(
            node.position!.start.line - 1,
            node.position!.start.column - 2,
            node.position!.end.line - 1,
            node.position!.end.column - 1
          )
        : astPositionToFoamRange(node.position!);

      note.links.push({
        type: 'wikilink',
        rawText: literalContent,
        range,
        isEmbed,
        definition: (node as any).value,
      });
    }
    if (node.type === 'link' || node.type === 'image') {
      const targetUri = (node as any).url;
      const uri = note.uri.resolve(targetUri);
      if (uri.path === note.uri.path) {
        return;
      }
      const literalContent = noteSource.substring(
        node.position!.start.offset!,
        node.position!.end.offset!
      );
      if (uri.scheme !== 'file') {
        note.links.push({
          type: 'external',
          rawText: literalContent,
          range: astPositionToFoamRange(node.position!),
          isEmbed: literalContent.startsWith('!'),
          definition: targetUri,
        });
        return;
      }
      note.links.push({
        type: 'link',
        rawText: literalContent,
        range: astPositionToFoamRange(node.position!),
        isEmbed: literalContent.startsWith('!'),
      });
    }
    if (node.type === 'linkReference') {
      const identifier: string = (node as any).identifier ?? '';
      if (identifier.startsWith('^')) {
        // Footnote references ([^label]) are parsed as linkReference nodes
        // by remark-parse
        return;
      }
      const literalContent = noteSource.substring(
        node.position!.start.offset!,
        node.position!.end.offset!
      );

      note.links.push({
        type: 'link',
        rawText: literalContent,
        range: astPositionToFoamRange(node.position!),
        isEmbed: false,
        definition: identifier,
      });
    }
  },
};

const FOOTNOTE_DEF_RE = /^[ ]{0,3}\[\^([^\]]+)\]:/;
const FOOTNOTE_REF_RE = /\[\^([^\]]+)\]/g;

const handleError = (
  plugin: ParserPlugin,
  fnName: string,
  uri: URI | undefined,
  e: unknown
): void => {
  const name = plugin.name || '';
  Logger.warn(
    `Error while executing [${fnName}] in plugin [${name}]. ${
      uri ? 'for file [' + uri.toString() : ']'
    }.`,
    e
  );
};

const astPointToFoamPosition = (point: Point): Position => {
  return Position.create(point.line - 1, point.column - 1);
};

const astPositionToFoamRange = (pos: AstPosition): Range =>
  Range.create(
    pos.start.line - 1,
    pos.start.column - 1,
    pos.end.line - 1,
    pos.end.column - 1
  );

const blockParser = unified().use(markdownParse, { gfm: true });
/**
 * The block starting at `line`: a list item with its sub-lists, or a heading
 * with its sub-sections; otherwise the line alone.
 */
export const getBlockFor = (
  markdown: string,
  line: number | Position
): { block: string; nLines: number } => {
  const searchLine = typeof line === 'number' ? line : line.line;
  const tree = blockParser.parse(markdown);
  const lines = markdown.split('\n');
  let startLine = -1;
  let endLine = -1;

  visit(tree, ['listItem'], (node: any) => {
    if (node.position.start.line === searchLine + 1) {
      startLine = node.position.start.line - 1;
      endLine = node.position.end.line;
      return visit.EXIT;
    }
  });

  let headingLevel = -1;
  visit(tree, ['heading'], (node: any) => {
    if (startLine > -1 && node.depth <= headingLevel) {
      endLine = node.position.start.line - 1;
      return visit.EXIT;
    }
    if (node.position.start.line === searchLine + 1) {
      headingLevel = node.depth;
      startLine = node.position.start.line - 1;
      endLine = lines.length - 1;
    }
  });

  const nLines = startLine === -1 ? 1 : endLine - startLine;
  const block =
    startLine === -1
      ? (lines[searchLine] ?? '')
      : lines.slice(startLine, endLine).join('\n');

  return { block, nLines };
};

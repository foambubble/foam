/*global markdownit:readonly*/

import markdownItRegex from 'markdown-it-regex';
import { FoamWorkspace } from '@foam/core';
import { Logger } from '@foam/core';
import { Resource, ResourceParser, Block } from '@foam/core';
import { MarkdownLink } from '@foam/core';
import { URI } from '@foam/core';
import { Position } from '@foam/core';
import { TextEdit } from '@foam/core';
import { isNone, isSome } from '@foam/core';
import { stripFrontMatter, stripFrontMatterAndTitle } from '@foam/core';
import { RenderContext } from '@foam/core';
import { SourceReader } from '@foam/core';

export const WIKILINK_EMBED_REGEX =
  /((?:(?:full|content)-(?:inline|card)|full|content|inline|card)?!\[\[[^[\]]+?\]\])/;
// markdown-it-regex supports only one capture group in its regex.
export const WIKILINK_EMBED_REGEX_GROUPS =
  /((?:\w+)|(?:(?:\w+)-(?:\w+)))?!\[\[([^|[\]]+?)(\|[^[\]]+?)?\]\]/;
export const CONFIG_EMBED_NOTE_TYPE = 'preview.embedNoteType';
const LOADING_PLACEHOLDER = '<span class="foam-embed-loading">Loading…</span>';

/**
 * Pass the same `renderContext` into `markdownItFoamQuery`, or embed↔query
 * cycles go undetected.
 */
export interface WikilinkEmbedOptions {
  /** Resolves `![[#section]]` when the render context stack is empty. */
  getCurrentResource?: (env?: any) => Resource | null;
  /** Returns the instance that renders the embedded note; it is called
   * mid-render, so it may be `md` itself. Defaults to `md`. */
  createInnerMd?: () => markdownit;
  renderContext: RenderContext;
  /**
   * Returns the text of an embedded note: `undefined` while it isn't available
   * yet, which embeds a loading placeholder, and `null` for a note without
   * text, which embeds as nothing.
   */
  readSource: SourceReader;
  /**
   * Returns the configured embed note type (e.g. `full-inline`, `content-card`).
   * Defaults to `() => 'full-card'`.
   */
  getEmbedNoteType?: () => string;
}

export const markdownItWikilinkEmbed = (
  md: markdownit,
  workspace: FoamWorkspace,
  parser: ResourceParser,
  options: WikilinkEmbedOptions
) => {
  const {
    getCurrentResource,
    createInnerMd,
    renderContext,
    readSource,
    getEmbedNoteType = () => 'full-card',
  } = options;
  const resolveCurrentNote = (): Resource | null => {
    const stack = renderContext.current();
    if (stack.length > 0) {
      const top = stack[stack.length - 1];
      return workspace.find(top) ?? null;
    }
    return getCurrentResource ? getCurrentResource(undefined) : null;
  };

  return md.use(markdownItRegex, {
    name: 'embed-wikilinks',
    regex: WIKILINK_EMBED_REGEX,
    replace: (wikilinkItem: string) => {
      try {
        const [, noteEmbedModifier, wikilink, parametersString] =
          wikilinkItem.match(WIKILINK_EMBED_REGEX_GROUPS)!;

        let includedNote = workspace.find(wikilink);

        if (!includedNote && wikilink.startsWith('#')) {
          const currentResource = resolveCurrentNote();
          if (currentResource) {
            const fragment = wikilink.slice(1);
            includedNote = {
              ...currentResource,
              uri: currentResource.uri.with({ fragment }),
            };
          }
        }

        if (!includedNote) {
          return `![[${wikilink}]]`;
        }

        const isSelfRefFragment = wikilink.startsWith('#');
        const cycleWarning = (): string => {
          const stackPaths = renderContext
            .current()
            .map(u => u.path.toLocaleLowerCase());
          return `
<div class="foam-cyclic-link-warning">
  Cyclic link detected for wikilink: ${wikilink}
  <div class="foam-cyclic-link-warning__stack">
    Link sequence:
    <ul>
      ${stackPaths.map(ref => `<li>${ref}</li>`).join('')}
    </ul>
  </div>
</div>
          `;
        };

        if (!isSelfRefFragment && renderContext.has(includedNote.uri)) {
          return cycleWarning();
        }

        let content: string | null;
        try {
          content = getNoteContent(
            includedNote,
            noteEmbedModifier,
            parser,
            workspace,
            md,
            getEmbedNoteType,
            readSource,
            parametersString
          );
        } catch (e) {
          Logger.error(
            `Error while including ${wikilinkItem} into the current document of the Preview panel`,
            e
          );
          return '';
        }
        if (content === null) {
          return '';
        }

        const entered = isSelfRefFragment
          ? false
          : renderContext.enter(includedNote.uri);
        if (!isSelfRefFragment && !entered) {
          return cycleWarning();
        }
        try {
          const innerMd = createInnerMd ? createInnerMd() : md;
          return innerMd.render(content);
        } finally {
          if (entered) {
            renderContext.exit(includedNote.uri);
          }
        }
      } catch (e) {
        Logger.error(
          `Error while including ${wikilinkItem} into the current document of the Preview panel`,
          e
        );
        return '';
      }
    },
  });
};

function getNoteContent(
  includedNote: Resource,
  noteEmbedModifier: string | undefined,
  parser: ResourceParser,
  workspace: FoamWorkspace,
  md: markdownit,
  getEmbedNoteType: () => string,
  readSource: SourceReader,
  parametersString?: string
): string | null {
  let content = `Embed for [[${includedNote.uri.path}]]`;
  let toRender: string;

  switch (includedNote.type) {
    case 'note': {
      const noteText = readSource(includedNote.uri.asPlain());
      if (noteText === null) {
        return null;
      }
      const { noteScope, noteStyle } = retrieveNoteConfig(
        noteEmbedModifier,
        getEmbedNoteType
      );

      const formatter: EmbedNoteFormatter =
        noteStyle === 'card'
          ? cardFormatter
          : noteStyle === 'inline'
            ? inlineFormatter
            : cardFormatter;

      content =
        noteText === undefined
          ? LOADING_PLACEHOLDER
          : withLinksRelativeToWorkspaceRoot(
              includedNote.uri,
              extractNoteText(includedNote, noteText, noteScope === 'content'),
              parser,
              workspace
            );
      toRender = formatter(content, md);
      break;
    }
    case 'attachment':
      content = `
<div class="embed-container-attachment">
${md.renderInline('[[' + includedNote.uri.path + ']]')}<br/>
Embed for attachments is not supported
</div>`;
      toRender = md.render(content);
      break;
    case 'image': {
      const imageParams = parseImageParameters(
        includedNote.uri.path,
        parametersString
      );
      const imageHtml = generateImageStyles(imageParams, md);
      content = `<div class="embed-container-image">${imageHtml}</div>`;
      toRender = content;
      break;
    }
    default:
      toRender = content;
  }

  return toRender;
}

export function withLinksRelativeToWorkspaceRoot(
  noteUri: URI,
  noteText: string,
  parser: ResourceParser,
  workspace: FoamWorkspace
): string {
  const note = parser.parse(noteUri, noteText);
  const edits = note.links
    .map(link => {
      const info = MarkdownLink.analyzeLink(link);
      const resource = workspace.find(info.target, noteUri);
      if (isNone(resource)) {
        return null;
      }
      return MarkdownLink.createUpdateLinkEdit(link, {
        target: resource.uri.path,
      });
    })
    .filter(isSome)
    .sort((a, b) => Position.compareTo(b.range.start, a.range.start));
  const text = edits.reduce(
    (text, edit) => TextEdit.apply(text, edit),
    noteText
  );
  return text;
}

export function retrieveNoteConfig(
  explicitModifier: string | undefined,
  getEmbedNoteType: () => string
): {
  noteScope: string;
  noteStyle: string;
} {
  const config = getEmbedNoteType();
  let [noteScope, noteStyle] = config.split('-');

  if (explicitModifier !== undefined) {
    if (['full', 'content'].includes(explicitModifier)) {
      noteScope = explicitModifier;
    } else if (['card', 'inline'].includes(explicitModifier)) {
      noteStyle = explicitModifier;
    } else {
      [noteScope, noteStyle] = explicitModifier.split('-');
    }
  }
  return { noteScope, noteStyle };
}

function extractNoteText(
  note: Resource,
  noteText: string,
  withoutTitle: boolean
): string {
  const rows = noteText.split('\n');
  const fragment = note.uri.fragment;
  if (fragment.startsWith('^')) {
    const block = Resource.findBlock(note, fragment.slice(1));
    if (isSome(block)) {
      return extractBlockContent(noteText, note, block);
    }
  } else if (fragment) {
    const section = Resource.findSection(note, fragment);
    if (isSome(section)) {
      const start = withoutTitle
        ? section.headingRange.end.line + 1
        : section.range.start.line;
      return rows.slice(start, section.range.end.line).join('\n');
    }
  }
  return withoutTitle
    ? stripFrontMatterAndTitle(noteText, note.sections)
    : stripFrontMatter(noteText);
}

/**
 * For a heading block, returns its section (heading + body); for other blocks,
 * the block's lines. Block anchor markers are stripped.
 */
export function extractBlockContent(
  noteText: string,
  note: Resource,
  block: Block
): string {
  const rows = noteText.split('\n');
  if (block.type === 'heading') {
    const headingText = rows[block.range.start.line];
    const section = note.sections.find(
      s => s.range.start.line === block.range.start.line
    );
    if (isSome(section)) {
      return rows
        .slice(section.range.start.line, section.range.end.line)
        .join('\n')
        .replace(/\s\^[a-zA-Z0-9-]+$/m, '');
    }
    return headingText.replace(/\s\^[a-zA-Z0-9-]+$/, '');
  }
  return rows
    .slice(block.range.start.line, block.range.end.line + 1)
    .join('\n')
    .replace(/\s\^[a-zA-Z0-9-]+$/gm, '');
}

export type EmbedNoteFormatter = (content: string, md: markdownit) => string;

function cardFormatter(content: string, md: markdownit): string {
  return `<div class="embed-container-note">\n\n${content}\n\n</div>`;
}

function inlineFormatter(content: string, md: markdownit): string {
  return content;
}

interface ImageParameters {
  filename: string;
  width?: string;
  height?: string;
  align?: 'center' | 'left' | 'right';
  alt?: string;
}

function parseImageParameters(
  wikilink: string,
  parametersString?: string
): ImageParameters {
  const result: ImageParameters = {
    filename: wikilink,
  };

  if (!parametersString) {
    return result;
  }

  const params = parametersString.slice(1).split('|');

  if (params.length === 0) {
    return result;
  }

  const sizeParam = params[0]?.trim();
  if (sizeParam) {
    const dimensionMatch = sizeParam.match(
      /^(\d+(?:\.\d+)?(?:px|%|em|rem|vw|vh)?)\s*x\s*(\d+(?:\.\d+)?(?:px|%|em|rem|vw|vh)?)$/i
    );
    if (dimensionMatch) {
      result.width = dimensionMatch[1]?.trim();
      result.height = dimensionMatch[2]?.trim();
    } else {
      result.width = sizeParam;
    }
  }

  const alignParam = params[1]?.trim().toLowerCase();
  if (alignParam && ['center', 'left', 'right'].includes(alignParam)) {
    result.align = alignParam as 'center' | 'left' | 'right';
  } else if (alignParam) {
    result.alt = params.slice(1).join('|').trim();
  }

  if (result.align && params.length > 2) {
    result.alt = params.slice(2).join('|').trim();
  }

  return result;
}

function generateImageStyles(params: ImageParameters, md: markdownit): string {
  const { filename, width, height, align, alt } = params;

  const styles: string[] = [];

  const cssWidth = toCssDimension(width);
  const cssHeight = toCssDimension(height);

  if (cssWidth) {
    styles.push(`width: ${cssWidth}`);

    if (!cssHeight) {
      styles.push('height: auto');
    }
  }

  if (cssHeight) {
    styles.push(`height: ${cssHeight}`);
  }

  const styleAttr = styles.length > 0 ? ` style="${styles.join('; ')}"` : '';
  const altAttr = alt ? ` alt="${escapeHtml(alt)}"` : ' alt=""';

  const imageHtml = `<img src="${md.normalizeLink(
    filename
  )}"${styleAttr}${altAttr}>`;

  if (align) {
    return `<div style="text-align: ${align};">${imageHtml}</div>`;
  }

  return imageHtml;
}

function toCssDimension(value: string | undefined): string | undefined {
  if (!value) {
    return undefined;
  }
  if (!/^\d+(?:\.\d+)?(?:px|%|em|rem|vw|vh)?$/i.test(value)) {
    return undefined;
  }
  return /^\d+(?:\.\d+)?$/.test(value) ? value + 'px' : value;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export { parseImageParameters, generateImageStyles };
export default markdownItWikilinkEmbed;

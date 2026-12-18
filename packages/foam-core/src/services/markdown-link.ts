import { ResourceLink } from '../model/note';
import { Range } from '../model/range';
import { URI } from '../model/uri';
import { TextEdit } from './text-edit';

function parseWikilink(text: string) {
  const open = text.indexOf('[[');
  const close = text.lastIndexOf(']]');
  if (open < 0 || close < open + 2) {
    return undefined;
  }
  const inner = text.slice(open + 2, close);
  const pipe = inner.indexOf('|');
  // Inside a GFM table cell, the pipe is written escaped as `\|`
  const escapedPipe = pipe > 0 && inner[pipe - 1] === '\\';
  const reference =
    pipe < 0 ? inner : inner.slice(0, escapedPipe ? pipe - 1 : pipe);
  const hash = reference.indexOf('#');
  return {
    target: hash < 0 ? reference : reference.slice(0, hash),
    section: hash < 0 ? '' : reference.slice(hash + 1),
    targetOffset: open + 2,
    sectionOffset: hash < 0 ? -1 : open + 2 + hash + 1,
    alias: pipe < 0 ? '' : inner.slice(pipe + 1),
    escapedPipe,
  };
}

function withoutTitle(url: string): string {
  const quote = url.at(-1);
  if (quote !== '"' && quote !== "'") {
    return url;
  }
  const opening = url.lastIndexOf(quote, url.length - 2);
  if (opening < 1 || !/\s/.test(url[opening - 1])) {
    return url;
  }
  return url.slice(0, opening).trimEnd();
}

function parseDirectLink(text: string) {
  const open = text.startsWith('![') ? 1 : 0;
  if (text[open] !== '[' || !text.endsWith(')')) {
    return undefined;
  }
  const divider = text.lastIndexOf('](');
  if (divider < open) {
    return undefined;
  }
  let url = text.slice(divider + 2, text.length - 1);
  let urlOffset = divider + 2;
  let title = '';
  if (url.startsWith('<')) {
    const close = url.indexOf('>');
    if (close < 0) {
      return undefined;
    }
    title = url.slice(close + 1);
    url = url.slice(1, close);
    urlOffset += 1;
  } else {
    const withoutIt = withoutTitle(url);
    title = url.slice(withoutIt.length);
    url = withoutIt;
  }
  const hash = url.indexOf('#');
  return {
    alias: text.slice(open + 1, divider),
    target: hash < 0 ? url : url.slice(0, hash),
    section: hash < 0 ? '' : url.slice(hash + 1),
    sectionOffset: hash < 0 ? -1 : urlOffset + hash + 1,
    title,
  };
}

export abstract class MarkdownLink {
  private static rangeOf(link: ResourceLink, span: [number, number]): Range {
    const { line, character } = link.range.start;
    return Range.create(line, character + span[0], line, character + span[1]);
  }

  public static analyzeLink(link: ResourceLink) {
    try {
      if (link.type === 'wikilink') {
        const wikilink = parseWikilink(link.rawText);
        if (!wikilink) {
          throw new Error('No wikilink found');
        }
        const { target, section, alias } = wikilink;
        const blockMatch = section.match(/^\^([a-zA-Z0-9-]+)$/);
        return {
          target: target.replace(/\\/g, ''),
          section: blockMatch ? '' : section,
          blockId: blockMatch?.[1] ?? '',
          alias,
        };
      }
      if (link.type === 'external') {
        const url =
          typeof link.definition === 'string'
            ? link.definition
            : ResourceLink.isResolvedReference(link)
              ? link.definition.url
              : link.rawText;
        return { target: url, section: '', blockId: '', alias: '' };
      }
      if (link.type === 'link') {
        if (ResourceLink.isResolvedReference(link)) {
          const referenceMatch = /^\[([^\]]*)\]/.exec(link.rawText);
          const alias = referenceMatch ? referenceMatch[1] : '';

          const definitionUri = URI.parse(link.definition.url, 'tmp');
          const defFragment = definitionUri.fragment;
          const defBlockMatch = defFragment?.match(/^\^([a-zA-Z0-9-]+)$/);
          return {
            target: definitionUri.path,
            section: defBlockMatch ? '' : (defFragment ?? ''),
            blockId: defBlockMatch?.[1] ?? '',
            alias: alias,
          };
        }

        const parsed = parseDirectLink(link.rawText);
        if (!parsed) {
          const referenceMatch = /^\[([^\]]*)\]/.exec(link.rawText);
          const alias = referenceMatch ? referenceMatch[1] : '';
          return {
            target: '',
            section: '',
            blockId: '',
            alias: alias,
          };
        }
        const { alias, target, section, title } = parsed;
        const blockMatch = section?.match(/^\^([a-zA-Z0-9-]+)$/);
        return {
          target,
          section: blockMatch ? '' : section,
          blockId: blockMatch?.[1] ?? '',
          alias: alias ?? '',
          title,
        };
      }
      throw new Error(`Link of type ${link.type} is not supported`);
    } catch (e) {
      throw new Error(`Couldn't parse link ${link.rawText} - ${e}`);
    }
  }

  /**
   * Range of `section` in `[[target#section|alias]]` or
   * `[alias](target#section)`, block anchors included. Undefined for other
   * link types, without a section, and for a link spanning lines.
   */
  public static getSectionRange(link: ResourceLink): Range | undefined {
    const span = MarkdownLink.getSectionSpan(link);
    return span ? MarkdownLink.rangeOf(link, span) : undefined;
  }

  /**
   * Range of `target` in `[[target#section|alias]]`. Undefined for other link
   * types and for a wikilink naming a section of the note it sits in.
   */
  public static getTargetRange(link: ResourceLink): Range | undefined {
    if (link.type !== 'wikilink') {
      return undefined;
    }
    const wikilink = parseWikilink(link.rawText);
    if (!wikilink?.target) {
      return undefined;
    }
    return MarkdownLink.rangeOf(link, [
      wikilink.targetOffset,
      wikilink.targetOffset + wikilink.target.length,
    ]);
  }

  private static getSectionSpan(
    link: ResourceLink
  ): [number, number] | undefined {
    if (link.type === 'wikilink') {
      const wikilink = parseWikilink(link.rawText);
      return wikilink?.section
        ? [
            wikilink.sectionOffset,
            wikilink.sectionOffset + wikilink.section.length,
          ]
        : undefined;
    }
    if (link.type !== 'link') {
      return undefined;
    }
    if (link.rawText.includes('\n')) {
      return undefined;
    }
    const parsed = parseDirectLink(link.rawText);
    return parsed && parsed.sectionOffset >= 0
      ? [parsed.sectionOffset, parsed.sectionOffset + parsed.section.length]
      : undefined;
  }

  public static createUpdateLinkEdit(
    link: ResourceLink,
    delta: {
      target?: string;
      section?: string;
      alias?: string;
      type?: 'wikilink' | 'link';
      isEmbed?: boolean;
    }
  ): TextEdit {
    if (link.type === 'external') {
      throw new Error('Cannot update an external link');
    }
    const { target, section, blockId, alias, title } =
      MarkdownLink.analyzeLink(link);
    const newTarget = delta.target ?? target;
    const existingFragment = blockId ? `^${blockId}` : section;
    const newSection = delta.section ?? existingFragment ?? '';
    const newAlias = delta.alias ?? alias ?? '';
    const sectionDivider = newSection ? '#' : '';
    const pipe =
      link.type === 'wikilink' && parseWikilink(link.rawText)?.escapedPipe
        ? '\\|'
        : '|';
    const aliasDivider = newAlias ? pipe : '';
    const embed = (delta.isEmbed ?? link.isEmbed) ? '!' : '';
    const type = delta.type ?? link.type;
    if (type === 'wikilink') {
      return {
        newText: `${embed}[[${newTarget}${sectionDivider}${newSection}${aliasDivider}${newAlias}]]`,
        range: link.range,
      };
    }
    if (type === 'link') {
      const defaultAlias = () => {
        return `${newTarget}${sectionDivider}${newSection}`;
      };
      const useAngles = newTarget.includes(' ') || newSection.includes(' ');
      const keptTitle = type === link.type ? (title ?? '') : '';
      return {
        newText: `${embed}[${newAlias ? newAlias : defaultAlias()}](${
          useAngles ? '<' : ''
        }${newTarget}${sectionDivider}${newSection}${
          useAngles ? '>' : ''
        }${keptTitle})`,
        range: link.range,
      };
    }
    throw new Error(`Unexpected state: link of type ${type} is not supported`);
  }
}

import { URI, URIComponents } from './uri';
import { Range } from './range';
import { Position } from './position';
import type { Task } from './task';
import { toSlug } from '../utils/slug';

export interface ResourceLink {
  type: 'wikilink' | 'link' | 'external';
  rawText: string;
  range: Range;
  isEmbed: boolean;
  definition?: string | NoteLinkDefinition;
}

export abstract class ResourceLink {
  /**
   * Check if this is any kind of reference-style link (resolved or unresolved)
   */
  static isReferenceStyleLink(link: ResourceLink): boolean {
    return link.definition !== undefined;
  }

  /**
   * Check if this is a reference-style link with unresolved definition
   */
  static isUnresolvedReference(
    link: ResourceLink
  ): link is ResourceLink & { definition: string } {
    return typeof link.definition === 'string';
  }

  /**
   * Check if this is a reference-style link with resolved definition
   */
  static isResolvedReference(
    link: ResourceLink
  ): link is ResourceLink & { definition: NoteLinkDefinition } {
    return typeof link.definition === 'object' && link.definition !== null;
  }

  /**
   * Check if this is a regular inline link (not reference-style)
   */
  static isRegularLink(link: ResourceLink): boolean {
    return link.definition === undefined;
  }
}

export interface NoteLinkDefinition {
  label: string;
  url: string;
  title?: string;
  range?: Range;
}

export abstract class NoteLinkDefinition {
  static format(definition: NoteLinkDefinition) {
    const url = definition.url.includes(' ')
      ? `<${definition.url}>`
      : definition.url;
    let text = `[${definition.label}]: ${url}`;
    if (definition.title) {
      // A `"` would close the title. Our parser doesn't read `\"` inside one,
      // so it is written as an entity. A backslash before punctuation or at
      // the end would be read as an escape, so it is escaped itself.
      const title = definition.title.replace(
        /"|\\(?=[!-/:-@[-`{-~]|$)/g,
        match => (match === '"' ? '&quot;' : '\\\\')
      );
      text = `${text} "${title}"`;
    }

    return text;
  }

  static isEqual(def1: NoteLinkDefinition, def2: NoteLinkDefinition): boolean {
    return (
      def1.label === def2.label &&
      def1.url === def2.url &&
      def1.title === def2.title
    );
  }
}

export interface Tag {
  label: string;
  range: Range;
}

export interface Alias {
  title: string;
  range: Range;
}

export interface Section {
  label: string;
  level: number;
  /** From the heading to the start of the next section at the same or a higher level */
  range: Range;
  /** The heading alone — one line for ATX, two or more for setext */
  headingRange: Range;
  /** The heading's text as written, without markers, closing `#`s or a trailing `^anchor` */
  labelRange: Range;
}

/** How a link's fragment names a heading: by its text, or by its slug */
export type SectionMatch = 'exact' | 'slug';

export abstract class Section {
  /**
   * How `reference` names a heading labelled `label`, or null if it does not.
   * The slug form is what the rest of the markdown world links by, so both
   * are accepted; `exact` is reported so a rewrite can answer in kind.
   */
  static match(label: string, reference: string): SectionMatch | null {
    if (!reference) {
      return null;
    }
    if (reference === label) {
      return 'exact';
    }
    return reference === toSlug(label) ? 'slug' : null;
  }
}

export type BlockType =
  | 'paragraph'
  | 'list-item'
  | 'list'
  | 'blockquote'
  | 'code'
  | 'table'
  | 'heading';

export interface Block {
  id: string;
  /** The range of the block's content (excludes the `^id` marker). */
  range: Range;
  /** The range of the `^id` marker itself */
  markerRange: Range;
  type: BlockType;
}

export abstract class Block {
  /**
   * Generates a random block ID suitable for use as a `^blockid` anchor.
   * Produces 6 lowercase alphanumeric characters, e.g. `"k4f2m1"`.
   */
  static generateId(): string {
    return Math.random().toString(36).slice(2, 8);
  }
}

export interface Footnote {
  /** The footnote identifier, e.g. `"1"` for `[^1]` */
  id: string;
  /** Range of the full definition line, e.g. `[^1]: text`. Null if definition is missing. */
  definitionRange: Range | null;
  /** Ranges of each inline reference, e.g. `[^1]` occurrences */
  references: Range[];
}

export abstract class Footnote {
  static findByPosition(
    resource: Resource,
    position: Position
  ): Footnote | null {
    for (const footnote of resource.footnotes) {
      for (const ref of footnote.references) {
        if (Range.containsPosition(ref, position)) {
          return footnote;
        }
      }
    }
    return null;
  }
}

export interface Resource {
  uri: URI;
  type: string;
  title: string;
  properties: any;
  sections: Section[];
  blocks: Block[];
  tags: Tag[];
  aliases: Alias[];
  links: ResourceLink[];
  footnotes: Footnote[];
  tasks: Task[];
}

export interface ResourceParser {
  parse: (uri: URI, text: string) => Resource;
}

/**
 * The plain-data (JSON-safe) form of a {@link Resource}. Identical to Resource
 * except `uri` is a {@link URIComponents} bag rather than a URI instance.
 */
export type ResourceJson = Omit<Resource, 'uri'> & { uri: URIComponents };

export abstract class Resource {
  public static toJSON(resource: Resource): ResourceJson {
    return { ...resource, uri: resource.uri.toJSON() };
  }

  public static fromJSON(data: ResourceJson): Resource {
    return { ...data, uri: URI.fromJSON(data.uri) };
  }

  public static sortByTitle(a: Resource, b: Resource) {
    return a.title.localeCompare(b.title);
  }

  public static sortByPath(a: Resource, b: Resource) {
    return a.uri.path.localeCompare(b.uri.path);
  }

  public static isResource(thing: any): thing is Resource {
    if (!thing) {
      return false;
    }
    return (
      (thing as Resource).uri instanceof URI &&
      typeof (thing as Resource).title === 'string' &&
      typeof (thing as Resource).type === 'string' &&
      typeof (thing as Resource).properties === 'object' &&
      typeof (thing as Resource).tags === 'object' &&
      typeof (thing as Resource).aliases === 'object' &&
      typeof (thing as Resource).links === 'object'
    );
  }

  /**
   * The section `reference` names, by heading text or by slug. A slug that
   * names more than one heading is too ambiguous to act on and finds none.
   * Slugs are only computed once the heading text has failed to match.
   */
  public static findSection(
    resource: Resource,
    reference: string
  ): Section | null {
    if (!reference) {
      return null;
    }
    const exact = resource.sections.find(
      s => Section.match(s.label, reference) === 'exact'
    );
    if (exact) {
      return exact;
    }
    const bySlug = resource.sections.filter(
      s => Section.match(s.label, reference) === 'slug'
    );
    return bySlug.length === 1 ? bySlug[0] : null;
  }

  public static findBlock(resource: Resource, id: string): Block | null {
    if (id) {
      return resource.blocks.find(b => b.id === id) ?? null;
    }
    return null;
  }

  /**
   * Returns the deepest section whose range contains the given position, or
   * undefined if the position does not fall within any section.
   *
   * Note: parent sections (e.g. h1) have ranges that extend to the end of the
   * document and therefore overlap with their child sections (h2, h3, …).
   * Iterating in reverse start-position order (sections are sorted by start)
   * ensures the innermost/deepest section is returned.
   */
  public static getSectionAtPosition(
    resource: Resource,
    position: Position
  ): Section | undefined {
    if (!resource.sections) {
      return undefined;
    }
    for (let i = resource.sections.length - 1; i >= 0; i--) {
      if (Range.containsPosition(resource.sections[i].range, position)) {
        return resource.sections[i];
      }
    }
    return undefined;
  }
}

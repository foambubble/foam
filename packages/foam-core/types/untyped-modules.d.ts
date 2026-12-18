/**
 * Declarations for dependencies that ship no types and have no @types
 * package for the version in use. Only what @foam/core calls is declared.
 */

declare module 'github-slugger' {
  class BananaSlug {
    static slug(value: string, maintainCase?: boolean): string;
    slug(value: string, maintainCase?: boolean): string;
    reset(): void;
  }
  export = BananaSlug;
}

declare module 'remark-wiki-link' {
  import { Plugin } from 'unified';
  const wikiLinkPlugin: Plugin<[{ aliasDivider?: string }?]>;
  export = wikiLinkPlugin;
}

/**
 * Declarations for dependencies that ship no types and have no @types
 * package for the version in use. Only what foam-vscode calls is declared.
 */

declare module 'markdown-it-footnote' {
  import MarkdownIt from 'markdown-it';
  const footnotePlugin: MarkdownIt.PluginSimple;
  export = footnotePlugin;
}

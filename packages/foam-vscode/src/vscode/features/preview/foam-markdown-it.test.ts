import { createMarkdownParser, FoamGraph, SourceReader, URI } from '@foam/core';
import { createTestWorkspace } from '@foam/core/test';
import { createFoamMarkdownIt } from './foam-markdown-it';

describe('createFoamMarkdownIt', () => {
  const source = 'Some text[^1].\n\n[^1]: The footnote.\n';

  const build = (footnotes?: boolean) => {
    const workspace = createTestWorkspace();
    return createFoamMarkdownIt({
      workspace,
      graph: FoamGraph.fromWorkspace(workspace),
      parser: createMarkdownParser([]),
      linkResolver: () => ({}),
      getCurrentResource: () => null,
      readSource: () => null,
      footnotes,
    });
  };

  it('renders footnotes by default', () => {
    const html = build().render(source);
    expect(html).toContain('class="footnote-ref"');
    expect(html).toContain('class="footnotes"');
  });

  it('leaves footnote syntax alone when footnotes are disabled (#1705)', () => {
    const html = build(false).render(source);
    expect(html).not.toContain('class="footnote');
    expect(html).toContain('<p>Some text[^1].</p>');
  });
});

describe('note text in embeds and source fields', () => {
  const root = URI.parse('vscode-vfs://github/foambubble/notes', null);
  const childUri = root.joinPath('child.md');
  const childText = '# Child\n\nText of a note on a remote file system\n';

  const build = (readSource: SourceReader) => {
    const parser = createMarkdownParser([]);
    const workspace = createTestWorkspace([root]).set(
      parser.parse(childUri, childText)
    );
    return createFoamMarkdownIt({
      workspace,
      graph: FoamGraph.fromWorkspace(workspace),
      parser,
      linkResolver: () => ({}),
      getCurrentResource: () => null,
      getEmbedNoteType: () => 'full-inline',
      readSource,
    });
  };

  const readChild = (uri: URI) => (uri.isEqual(childUri) ? childText : null);

  it('comes from readSource when the note is not a local file', () => {
    const html = build(readChild).render('![[child]]');
    expect(html).toContain('Text of a note on a remote file system');
  });

  it('fills source fields from readSource when the note is not a local file', () => {
    const html = build(readChild).render(
      '```foam-query\nfilter:\n  path: child\nselect: [title, body]\n```'
    );
    expect(html).toContain('Text of a note on a remote file system');
  });

  it('leaves the embed empty while the text is not available yet', () => {
    const html = build(() => undefined).render('Before\n\n![[child]]');
    expect(html).toContain('Before');
    expect(html).not.toContain('Child');
  });
});

describe('heading text seen by the VS Code outline', () => {
  // Mirrors how vscode-markdown-languageservice turns heading tokens into the
  // text shown in the outline and used for the heading slug.
  const toPlainText = (token: any): string => {
    if (token.children) {
      return token.children.map(toPlainText).join('');
    }
    switch (token.type) {
      case 'text':
      case 'emoji':
      case 'code_inline':
        return token.content;
      default:
        return '';
    }
  };

  it('keeps wikilinks in heading text (#1810)', () => {
    const workspace = createTestWorkspace();
    const md = createFoamMarkdownIt({
      workspace,
      graph: FoamGraph.fromWorkspace(workspace),
      parser: createMarkdownParser([]),
      linkResolver: () => ({}),
      getCurrentResource: () => null,
      readSource: () => null,
    });

    const tokens = md.parse(
      '## example header and a [[wikilink]] and so on',
      {}
    );

    expect(toPlainText(tokens[1])).toEqual(
      'example header and a [[wikilink]] and so on'
    );
  });
});

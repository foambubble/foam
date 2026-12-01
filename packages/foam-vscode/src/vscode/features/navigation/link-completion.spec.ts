/* @unit-ready */

import * as vscode from 'vscode';
import { createMarkdownParser } from '@foam/core';
import { FoamGraph } from '@foam/core';
import { FoamWorkspace } from '@foam/core';
import { URI } from '@foam/core';
import {
  createTestNote,
  createTestWorkspace,
  InMemoryDataStore,
} from '../../../test/test-utils';
import {
  cleanWorkspace,
  closeEditors,
  createFile,
  deleteFile,
  getFoamFromVSCode,
  getUriInWorkspace,
  showInEditor,
  waitForNoteInFoamWorkspace,
  withModifiedFoamConfiguration,
} from '../../../test/test-utils-vscode';
import { fromVsCodeUri, toVsCodeUri } from '../../utils/vsc-utils';
import {
  WikilinkCompletionProvider,
  SectionCompletionProvider,
} from './link-completion';
import { CONVERT_WIKILINK_TO_MDLINK } from '../editing/convert-links';

describe('Link Completion', () => {
  const parser = createMarkdownParser([]);
  const root = fromVsCodeUri(vscode.workspace.workspaceFolders[0].uri);
  const ws = createTestWorkspace();
  ws.set(
    createTestNote({
      root,
      uri: 'file-name.md',
      sections: ['Section One', 'Section Two'],
    })
  )
    .set(
      createTestNote({
        root,
        uri: 'File name with spaces.md',
      })
    )
    .set(
      createTestNote({
        root,
        uri: 'path/to/file.md',
        links: [{ slug: 'placeholder text' }],
      })
    )
    .set(
      createTestNote({
        root,
        uri: 'another/file.md',
      })
    );
  const graph = FoamGraph.fromWorkspace(ws);

  beforeAll(async () => {
    await cleanWorkspace();
  });

  afterAll(async () => {
    ws.dispose();
    graph.dispose();
    await cleanWorkspace();
  });

  beforeEach(async () => {
    await closeEditors();
  });

  it('should not return any link for empty documents', async () => {
    const { uri } = await createFile('');
    const { doc } = await showInEditor(uri);
    const provider = new WikilinkCompletionProvider(ws, graph);

    const links = await provider.provideCompletionItems(
      doc,
      new vscode.Position(0, 0)
    );

    expect(links).toBeNull();
  });

  it('should not return link outside the wikilink brackets', async () => {
    const { uri } = await createFile('[[file]] then');
    const { doc } = await showInEditor(uri);
    const provider = new WikilinkCompletionProvider(ws, graph);

    const links = await provider.provideCompletionItems(
      doc,
      new vscode.Position(0, 12)
    );

    expect(links).toBeNull();
  });

  it('should return notes with unique identifiers, and placeholders', async () => {
    for (const text of ['[[', '[[file]] [[', '[[file]] #tag [[']) {
      const { uri } = await createFile(text);
      const { doc } = await showInEditor(uri);
      const provider = new WikilinkCompletionProvider(ws, graph);

      const links = await provider.provideCompletionItems(
        doc,
        new vscode.Position(0, text.length)
      );

      expect(links.items.length).toEqual(5);
      expect(new Set(links.items.map(i => i.insertText))).toEqual(
        new Set([
          'to/file',
          'another/file',
          'File name with spaces',
          'file-name',
          'placeholder text',
        ])
      );
    }
  });

  it('replaces everything typed since the [[ that opens the link', async () => {
    const text = '[[a [[b';
    const { uri } = await createFile(text);
    const { doc } = await showInEditor(uri);
    const provider = new WikilinkCompletionProvider(ws, graph);

    const links = await provider.provideCompletionItems(
      doc,
      new vscode.Position(0, text.length)
    );

    expect(links.items[0].range).toEqual(
      new vscode.Range(0, 2, 0, text.length)
    );
  });

  it('should support label setting', async () => {
    const { uri: noteUri, content } = await createFile(`# My Note Title`);
    const workspace = createTestWorkspace();
    workspace.set(parser.parse(noteUri, content));
    const provider = new WikilinkCompletionProvider(
      workspace,
      FoamGraph.fromWorkspace(workspace)
    );

    const { uri } = await createFile('[[');
    const { doc } = await showInEditor(uri);

    await withModifiedFoamConfiguration(
      'completion.label',
      'title',
      async () => {
        const links = await provider.provideCompletionItems(
          doc,
          new vscode.Position(0, 3)
        );

        expect(links.items.map(i => i.label)).toEqual(['My Note Title']);
      }
    );

    await withModifiedFoamConfiguration(
      'completion.label',
      'path',
      async () => {
        const links = await provider.provideCompletionItems(
          doc,
          new vscode.Position(0, 3)
        );

        expect(links.items.map(i => i.label)).toEqual([noteUri.getBasename()]);
      }
    );

    await withModifiedFoamConfiguration(
      'completion.label',
      'identifier',
      async () => {
        const links = await provider.provideCompletionItems(
          doc,
          new vscode.Position(0, 3)
        );

        expect(links.items.map(i => i.label)).toEqual([
          workspace.getIdentifier(noteUri),
        ]);
      }
    );
  });

  it('lets a filter that matches from the start find a note in a folder by its name', async () => {
    const { uri: noteUri, content } = await createFile(`# Folder Note`, [
      'folder',
      'folder-note.md',
    ]);
    const workspace = createTestWorkspace();
    workspace.set(parser.parse(noteUri, content));
    const provider = new WikilinkCompletionProvider(
      workspace,
      FoamGraph.fromWorkspace(workspace)
    );
    const { uri } = await createFile('[[folder-n');
    const { doc } = await showInEditor(uri);
    const position = new vscode.Position(0, '[[folder-n'.length);
    // Keeps an item when what was typed is a prefix of its filter text
    const matchesFromStart = (item: vscode.CompletionItem, typed: string) =>
      (item.filterText ?? String(item.label))
        .toLowerCase()
        .startsWith(typed.toLowerCase());

    await withModifiedFoamConfiguration(
      'completion.label',
      'path',
      async () => {
        const [item] = (await provider.provideCompletionItems(doc, position))
          .items;

        expect(item.label).toEqual('folder/folder-note.md');
        expect(matchesFromStart(item, 'folder-n')).toBe(true);
        expect(item.filterText).toContain('folder/folder-note.md');
      }
    );

    await withModifiedFoamConfiguration(
      'completion.label',
      'title',
      async () => {
        const [item] = (await provider.provideCompletionItems(doc, position))
          .items;

        expect(matchesFromStart(item, 'Folder N')).toBe(true);
      }
    );

    await deleteFile(noteUri);
    await deleteFile(uri);
  });

  it('should support alias setting', async () => {
    const { uri: noteUri, content } = await createFile(`# My Note Title`);
    const workspace = createTestWorkspace();
    workspace.set(parser.parse(noteUri, content));
    const provider = new WikilinkCompletionProvider(
      workspace,
      FoamGraph.fromWorkspace(workspace)
    );

    const { uri } = await createFile('[[');
    const { doc } = await showInEditor(uri);

    await withModifiedFoamConfiguration(
      'completion.useAlias',
      'never',
      async () => {
        const links = await provider.provideCompletionItems(
          doc,
          new vscode.Position(0, 3)
        );

        expect(links.items.map(i => i.insertText)).toEqual([
          workspace.getIdentifier(noteUri),
        ]);
      }
    );

    await withModifiedFoamConfiguration(
      'completion.useAlias',
      'whenPathDiffersFromTitle',
      async () => {
        const links = await provider.provideCompletionItems(
          doc,
          new vscode.Position(0, 3)
        );

        expect(links.items.map(i => i.insertText)).toEqual([
          `${workspace.getIdentifier(noteUri)}|My Note Title`,
        ]);
      }
    );
  });

  it('should return sections for other notes', async () => {
    for (const text of [
      '[[file-name#',
      '[[file]] [[file-name#',
      '[[file]] #tag [[file-name#',
    ]) {
      const { uri } = await createFile(text);
      const { doc } = await showInEditor(uri);
      const provider = new SectionCompletionProvider(ws);

      const links = await provider.provideCompletionItems(
        doc,
        new vscode.Position(0, text.length)
      );

      expect(new Set(links.items.map(i => i.label))).toEqual(
        new Set(['Section One', 'Section Two'])
      );
    }
  });

  it('replaces the section typed since the # that follows the target', async () => {
    const text = 'See [[file-name#Sec';
    const { uri } = await createFile(text);
    const { doc } = await showInEditor(uri);
    const provider = new SectionCompletionProvider(ws);

    const links = await provider.provideCompletionItems(
      doc,
      new vscode.Position(0, text.length)
    );

    expect(links.items[0].range).toEqual(
      new vscode.Range(0, 'See [[file-name#'.length, 0, text.length)
    );
  });

  it('should return sections within the note', async () => {
    const { uri, content } = await createFile(`
# Section 1

Content of section 1

# Section 2

Content of section 2

[[#
`);
    ws.set(parser.parse(uri, content));

    const { doc } = await showInEditor(uri);
    const provider = new SectionCompletionProvider(ws);

    const links = await provider.provideCompletionItems(
      doc,
      new vscode.Position(9, 3)
    );

    expect(new Set(links.items.map(i => i.label))).toEqual(
      new Set(['Section 1', 'Section 2'])
    );
  });

  it('should return block IDs when fragment starts with ^', async () => {
    const { uri, content } = await createFile(`
A paragraph ^block-one

Another paragraph ^block-two

[[#^
`);
    ws.set(parser.parse(uri, content));

    const { doc } = await showInEditor(uri);
    const provider = new SectionCompletionProvider(ws);

    const links = await provider.provideCompletionItems(
      doc,
      new vscode.Position(5, 5)
    );

    expect(new Set(links.items.map(i => i.label))).toEqual(
      new Set(['^block-one', '^block-two'])
    );
  });

  it('should return block IDs for another note when fragment starts with ^', async () => {
    const { uri, content } = await createFile(`A paragraph ^myblock`, [
      'note-with-blocks.md',
    ]);
    ws.set(parser.parse(uri, content));

    const text = '[[note-with-blocks#^';
    const { uri: fileUri } = await createFile(text);
    const { doc } = await showInEditor(fileUri);
    const provider = new SectionCompletionProvider(ws);

    const links = await provider.provideCompletionItems(
      doc,
      new vscode.Position(0, text.length)
    );

    expect(links.items.map(i => i.label)).toContain('^myblock');
    expect(links.items.find(i => i.label === '^myblock').detail).toBe(
      'paragraph'
    );
  });

  it('should return empty list when note has no block anchors', async () => {
    const text = '[[file-name#^';
    const { uri } = await createFile(text);
    const { doc } = await showInEditor(uri);
    const provider = new SectionCompletionProvider(ws);

    const links = await provider.provideCompletionItems(
      doc,
      new vscode.Position(0, text.length)
    );

    // file-name.md has sections but no blocks
    expect(links.items).toHaveLength(0);
  });

  it('should return page alias', async () => {
    const { uri, content } = await createFile(
      `
---
alias: alias-a
---
[[
`,
      ['new-note-with-alias.md']
    );
    ws.set(parser.parse(uri, content));

    const { doc } = await showInEditor(uri);
    const provider = new WikilinkCompletionProvider(ws, graph);

    const links = await provider.provideCompletionItems(
      doc,
      new vscode.Position(4, 2)
    );

    const aliasCompletionItem = links.items.find(i => i.label === 'alias-a');
    expect(aliasCompletionItem).not.toBeNull();
    expect(aliasCompletionItem.label).toBe('alias-a');
    expect(aliasCompletionItem.insertText).toBe('new-note-with-alias|alias-a');
  });

  it('should support linkFormat setting - wikilink format (default)', async () => {
    const { uri: noteUri, content } = await createFile(`# My Note Title`);
    const workspace = createTestWorkspace();
    workspace.set(parser.parse(noteUri, content));
    const provider = new WikilinkCompletionProvider(
      workspace,
      FoamGraph.fromWorkspace(workspace)
    );

    const { uri } = await createFile('[[');
    const { doc } = await showInEditor(uri);

    await withModifiedFoamConfiguration(
      'completion.linkFormat',
      'wikilink',
      async () => {
        await withModifiedFoamConfiguration(
          'completion.useAlias',
          'never',
          async () => {
            const links = await provider.provideCompletionItems(
              doc,
              new vscode.Position(0, 2)
            );

            expect(links.items.length).toBe(1);
            expect(links.items[0].insertText).toBe(
              workspace.getIdentifier(noteUri)
            );
          }
        );
      }
    );
  });

  it('should support linkFormat setting - markdown link format', async () => {
    const { uri: noteUri, content } = await createFile(`# My Note Title`, [
      'my',
      'path',
      'to',
      'test-note.md',
    ]);
    const workspace = createTestWorkspace();
    workspace.set(parser.parse(noteUri, content));
    const provider = new WikilinkCompletionProvider(
      workspace,
      FoamGraph.fromWorkspace(workspace)
    );

    const { uri } = await createFile('[[');
    const { doc } = await showInEditor(uri);

    await withModifiedFoamConfiguration(
      'completion.linkFormat',
      'link',
      async () => {
        const links = await provider.provideCompletionItems(
          doc,
          new vscode.Position(0, 2)
        );

        expect(links.items.length).toBe(1);
        const insertText = String(links.items[0].insertText);

        // In test environment, the command converts wikilink to markdown after insertion
        // The insertText is the wikilink format, conversion happens via command
        // So we expect just the identifier (no alias because linkFormat === 'link')
        expect(insertText).toBe(workspace.getIdentifier(noteUri));

        // Commit characters should be empty when using conversion command
        expect(links.items[0].commitCharacters).toEqual([]);

        // Verify command is attached for conversion
        expect(links.items[0].command).toBeDefined();
        expect(links.items[0].command.command).toBe(
          CONVERT_WIKILINK_TO_MDLINK.command
        );
      }
    );
  });

  it('should support linkFormat setting with aliases - markdown format', async () => {
    const { uri: noteUri, content } = await createFile(`# My Different Title`, [
      'another-note.md',
    ]);
    const workspace = createTestWorkspace();
    workspace.set(parser.parse(noteUri, content));
    const provider = new WikilinkCompletionProvider(
      workspace,
      FoamGraph.fromWorkspace(workspace)
    );

    const { uri } = await createFile('[[');
    const { doc } = await showInEditor(uri);

    await withModifiedFoamConfiguration(
      'completion.linkFormat',
      'link',
      async () => {
        await withModifiedFoamConfiguration(
          'completion.useAlias',
          'whenPathDiffersFromTitle',
          async () => {
            const links = await provider.provideCompletionItems(
              doc,
              new vscode.Position(0, 2)
            );

            expect(links.items.length).toBe(1);
            const insertText = links.items[0].insertText;

            // When linkFormat is 'link', we don't use alias in insertText
            // The conversion command handles the title mapping
            expect(insertText).toBe(workspace.getIdentifier(noteUri));
            expect(links.items[0].commitCharacters).toEqual([]);

            // Verify command is attached for conversion
            expect(links.items[0].command).toBeDefined();
            expect(links.items[0].command.command).toBe(
              CONVERT_WIKILINK_TO_MDLINK.command
            );
          }
        );
      }
    );
  });

  it('should handle alias completion with markdown link format', async () => {
    const { uri, content } = await createFile(
      `
---
alias: test-alias
---
[[
`,
      ['note-with-alias.md']
    );
    ws.set(parser.parse(uri, content));

    const { doc } = await showInEditor(uri);
    const provider = new WikilinkCompletionProvider(ws, graph);

    await withModifiedFoamConfiguration(
      'completion.linkFormat',
      'link',
      async () => {
        const links = await provider.provideCompletionItems(
          doc,
          new vscode.Position(4, 2)
        );

        const aliasCompletionItem = links.items.find(
          i => i.label === 'test-alias'
        );
        expect(aliasCompletionItem).not.toBeNull();
        expect(aliasCompletionItem.label).toBe('test-alias');

        // Alias completions always use pipe syntax in insertText
        // The conversion command will convert it to markdown format
        expect(aliasCompletionItem.insertText).toBe(
          'note-with-alias|test-alias'
        );
        expect(aliasCompletionItem.commitCharacters).toEqual([]);

        // Verify command is attached for conversion
        expect(aliasCompletionItem.command).toBeDefined();
        expect(aliasCompletionItem.command.command).toBe(
          CONVERT_WIKILINK_TO_MDLINK.command
        );
      }
    );
  });

  describe('Directory index completion', () => {
    it('should use directory name as identifier when mode is resolve', async () => {
      const workspace = createTestWorkspace();
      workspace.set(createTestNote({ uri: '/root/bar/index.md' }));
      const provider = new WikilinkCompletionProvider(
        workspace,
        FoamGraph.fromWorkspace(workspace)
      );

      const { uri } = await createFile('[[');
      const { doc } = await showInEditor(uri);

      await withModifiedFoamConfiguration(
        'links.directory.mode',
        'resolve',
        async () => {
          const links = await provider.provideCompletionItems(
            doc,
            new vscode.Position(0, 2)
          );
          expect(links.items.map(i => String(i.insertText))).toContain('bar');
        }
      );
    });

    it('should use file identifier when mode is disabled', async () => {
      const workspace = createTestWorkspace();
      workspace.set(createTestNote({ uri: '/root/bar/index.md' }));
      const provider = new WikilinkCompletionProvider(
        workspace,
        FoamGraph.fromWorkspace(workspace)
      );

      const { uri } = await createFile('[[');
      const { doc } = await showInEditor(uri);

      await withModifiedFoamConfiguration(
        'links.directory.mode',
        'disabled',
        async () => {
          const links = await provider.provideCompletionItems(
            doc,
            new vscode.Position(0, 2)
          );
          expect(links.items.map(i => String(i.insertText))).toContain('index');
        }
      );
    });

    it('should fall back to file identifier when directory name is shadowed by a regular file', async () => {
      const workspace = createTestWorkspace();
      workspace.set(createTestNote({ uri: '/root/bar.md' }));
      workspace.set(createTestNote({ uri: '/root/bar/index.md' }));
      const provider = new WikilinkCompletionProvider(
        workspace,
        FoamGraph.fromWorkspace(workspace)
      );

      const { uri } = await createFile('[[');
      const { doc } = await showInEditor(uri);

      await withModifiedFoamConfiguration(
        'links.directory.mode',
        'resolve',
        async () => {
          const links = await provider.provideCompletionItems(
            doc,
            new vscode.Position(0, 2)
          );
          const insertTexts = links.items.map(i => String(i.insertText));
          // bar.md gets 'bar', bar/index.md falls back to 'index' (not 'bar' again)
          expect(insertTexts.filter(t => t === 'bar')).toHaveLength(1);
          expect(insertTexts).toContain('index');
        }
      );
    });
  });

  it('should ignore linkFormat setting for placeholder completions', async () => {
    const { uri } = await createFile('[[');
    const { doc } = await showInEditor(uri);
    const provider = new WikilinkCompletionProvider(ws, graph);

    // Test with wikilink format - should return plain text
    await withModifiedFoamConfiguration(
      'completion.linkFormat',
      'wikilink',
      async () => {
        const links = await provider.provideCompletionItems(
          doc,
          new vscode.Position(0, 2)
        );

        const placeholderItem = links.items.find(
          i => i.label === 'placeholder text'
        );
        expect(placeholderItem).not.toBeNull();
        expect(placeholderItem.insertText).toBe('placeholder text');
      }
    );

    // Test with markdown link format - should also return plain text (ignore format conversion)
    await withModifiedFoamConfiguration(
      'completion.linkFormat',
      'link',
      async () => {
        const links = await provider.provideCompletionItems(
          doc,
          new vscode.Position(0, 2)
        );

        const placeholderItem = links.items.find(
          i => i.label === 'placeholder text'
        );
        expect(placeholderItem).not.toBeNull();
        // Placeholders should remain as plain text, not converted to wikilink format
        expect(placeholderItem.insertText).toBe('placeholder text');
      }
    );
  });
});

describe('Link completion typed without accents', () => {
  // Notes resolve against the folder of the root, so their paths are
  // relative to the workspace folder
  const root = getUriInWorkspace('just-a-ref.md');
  const labelStyles = ['identifier', 'title', 'path'];

  afterAll(async () => {
    await cleanWorkspace();
  });

  // VS Code, not Foam, filters the items by what was typed. Its filter
  // ignores case but not accents, and by default only matches what was
  // typed from the start of a word of the filter text.
  const foundByTyping = (item: vscode.CompletionItem, typed: string) => {
    const text = ` ${item.filterText ?? String(item.label)}`.toLowerCase();
    return text.includes(` ${typed}`) || text.includes(`/${typed}`);
  };

  // Every test completes after the same `[[`: the items Foam offers there
  // do not depend on what is typed next
  let afterBrackets: vscode.TextDocument;
  beforeAll(async () => {
    const { uri } = await createFile('[[');
    afterBrackets = (await showInEditor(uri)).doc;
  });

  const completeWikilink = async (workspace: FoamWorkspace) => {
    const provider = new WikilinkCompletionProvider(
      workspace,
      FoamGraph.fromWorkspace(workspace)
    );
    const links = await provider.provideCompletionItems(
      afterBrackets,
      new vscode.Position(0, 2)
    );
    return links.items;
  };

  it('finds a note typed without accents, whatever the completion label', async () => {
    const workspace = createTestWorkspace().set(
      createTestNote({ root, uri: 'Café crème.md', title: 'Café crème' })
    );

    for (const labelStyle of labelStyles) {
      await withModifiedFoamConfiguration(
        'completion.label',
        labelStyle,
        async () => {
          const [item] = await completeWikilink(workspace);

          expect(foundByTyping(item, 'cafe')).toBe(true);
          expect(foundByTyping(item, 'creme')).toBe(true);
          expect(foundByTyping(item, 'cafe creme')).toBe(true);
        }
      );
    }
  });

  it('follows each part of the filter text with its form without accents', async () => {
    const workspace = createTestWorkspace().set(
      createTestNote({ root, uri: 'Été/Café crème.md', title: 'Crème brûlée' })
    );
    const filterTexts: Record<string, string | undefined> = {};

    for (const labelStyle of labelStyles) {
      await withModifiedFoamConfiguration(
        'completion.label',
        labelStyle,
        async () => {
          const [item] = await completeWikilink(workspace);
          filterTexts[labelStyle] = item.filterText;
        }
      );
    }

    expect(filterTexts).toEqual({
      identifier: 'Café crème cafe creme',
      title: 'Crème brûlée creme brulee',
      path: 'Café crème cafe creme Été/Café crème.md ete/cafe creme.md',
    });
  });

  it('leaves the filter text of a note without accents as it was', async () => {
    const workspace = createTestWorkspace().set(
      createTestNote({ root, uri: 'Plain Note.md', title: 'Plain Note' })
    );
    const filterTexts: Record<string, string | undefined> = {};

    for (const labelStyle of labelStyles) {
      await withModifiedFoamConfiguration(
        'completion.label',
        labelStyle,
        async () => {
          const [item] = await completeWikilink(workspace);
          filterTexts[labelStyle] = item.filterText;
        }
      );
    }

    expect(filterTexts).toEqual({
      identifier: undefined,
      title: undefined,
      path: 'Plain Note Plain Note.md',
    });
  });

  it('inserts and sorts a note with accents as before', async () => {
    const workspace = createTestWorkspace().set(
      createTestNote({ root, uri: 'Café crème.md', title: 'Café crème' })
    );

    for (const labelStyle of labelStyles) {
      await withModifiedFoamConfiguration(
        'completion.label',
        labelStyle,
        async () => {
          const [item] = await completeWikilink(workspace);

          expect(item.insertText).toBe('Café crème');
          expect(item.sortText).toBe(`0-${item.label}`);
        }
      );
    }
  });

  it('finds an alias typed without accents', async () => {
    const workspace = createTestWorkspace().set(
      createTestNote({ root, uri: 'dessert.md', aliases: ['Crème brûlée'] })
    );

    const items = await completeWikilink(workspace);
    const alias = items.find(i => i.label === 'Crème brûlée');

    expect(foundByTyping(alias, 'creme brulee')).toBe(true);
    expect(alias.insertText).toBe('dessert|Crème brûlée');
  });

  it('finds a placeholder typed without accents', async () => {
    const workspace = createTestWorkspace().set(
      createTestNote({ root, uri: 'note.md', links: [{ slug: 'Déjà vu' }] })
    );

    const items = await completeWikilink(workspace);
    const placeholder = items.find(i => i.label === 'Déjà vu');

    expect(foundByTyping(placeholder, 'deja vu')).toBe(true);
    expect(placeholder.insertText).toBe('Déjà vu');
  });

  it('finds a section typed without accents', async () => {
    const workspace = createTestWorkspace().set(
      createTestNote({ root, uri: 'cv.md', sections: ['Résumé', 'Skills'] })
    );
    const text = '[[cv#resume';
    const { uri } = await createFile(text);
    const { doc } = await showInEditor(uri);
    const provider = new SectionCompletionProvider(workspace);

    const sections = await provider.provideCompletionItems(
      doc,
      new vscode.Position(0, text.length)
    );
    const resume = sections.items.find(i => i.label === 'Résumé');
    const skills = sections.items.find(i => i.label === 'Skills');

    expect(foundByTyping(resume, 'resume')).toBe(true);
    expect(skills.filterText).toBeUndefined();
  });
});

describe('Completion item preview resolution', () => {
  class CountingDataStore extends InMemoryDataStore {
    public readCount = 0;

    async read(uri: URI): Promise<string | null> {
      this.readCount++;
      return super.read(uri);
    }
  }

  it('reads the note content only once when resolving the same item repeatedly', async () => {
    const root = fromVsCodeUri(vscode.workspace.workspaceFolders[0].uri);
    const { uri } = await createFile('[[');
    const { doc } = await showInEditor(uri);

    const dataStore = new CountingDataStore();
    const workspace = createTestWorkspace([root], dataStore);
    const target = createTestNote({ root, uri: 'target-note.md' });
    dataStore.set(target.uri, '# Target note content');
    workspace.set(target);
    const graph = FoamGraph.fromWorkspace(workspace);
    const provider = new WikilinkCompletionProvider(workspace, graph);

    const links = await provider.provideCompletionItems(
      doc,
      new vscode.Position(0, 2)
    );
    const item = links.items.find(i => i.insertText === 'target-note');
    expect(item).not.toBeUndefined();

    // VS Code calls resolveCompletionItem every time an item is highlighted,
    // which happens repeatedly while the user types
    await provider.resolveCompletionItem(item);
    await provider.resolveCompletionItem(item);
    await provider.resolveCompletionItem(item);

    expect(dataStore.readCount).toEqual(1);
  });
});

// Inserts the item through a WorkspaceEdit and then runs its command, as
// editors that are not text editors do.
const accept = async (
  item: vscode.CompletionItem,
  doc: vscode.TextDocument
) => {
  const edit = new vscode.WorkspaceEdit();
  edit.replace(doc.uri, item.range as vscode.Range, String(item.insertText));
  await vscode.workspace.applyEdit(edit);
  // VS Code gives a dirty file a text editor after a delay, so that none is
  // open holds only up to the command, not after it
  expect(vscode.window.activeTextEditor).toBeUndefined();
  await vscode.commands.executeCommand(
    item.command.command,
    ...(item.command.arguments ?? [])
  );
};

const completeAt = async (
  doc: vscode.TextDocument,
  position: vscode.Position,
  insertText: string
) => {
  const foam = await getFoamFromVSCode();
  const provider = new WikilinkCompletionProvider(foam.workspace, foam.graph);
  const links = await provider.provideCompletionItems(doc, position);
  return links.items.find(i => i.insertText === insertText);
};

describe('Accepting a completion when no text editor is open', () => {
  it('completes a note link without failing', async () => {
    await closeEditors();
    const target = await createFile('# Completion Target', [
      'completion-target-no-editor.md',
    ]);
    const source = await createFile('See [[]] here');
    await waitForNoteInFoamWorkspace(target.uri);
    const doc = await vscode.workspace.openTextDocument(
      toVsCodeUri(source.uri)
    );

    await withModifiedFoamConfiguration(
      'completion.useAlias',
      'never',
      async () => {
        const item = await completeAt(
          doc,
          new vscode.Position(0, 'See [['.length),
          'completion-target-no-editor'
        );
        await accept(item, doc);
      }
    );

    expect(doc.getText()).toBe('See [[completion-target-no-editor]] here');

    await deleteFile(target);
    await deleteFile(source);
  });
});

describe('Accepting a completion with linkFormat set to link', () => {
  it('converts a note completion to a markdown link when no text editor is open', async () => {
    await closeEditors();
    const target = await createFile('# Completion Target', [
      'completion-target.md',
    ]);
    const source = await createFile('See [[]] here');
    await waitForNoteInFoamWorkspace(target.uri);
    const doc = await vscode.workspace.openTextDocument(
      toVsCodeUri(source.uri)
    );

    await withModifiedFoamConfiguration(
      'completion.linkFormat',
      'link',
      async () => {
        const item = await completeAt(
          doc,
          new vscode.Position(0, 'See [['.length),
          'completion-target'
        );
        await accept(item, doc);
      }
    );

    expect(doc.getText()).toBe(
      'See [Completion Target](completion-target.md) here'
    );

    await deleteFile(target);
    await deleteFile(source);
  });

  it('converts an alias completion to a markdown link when no text editor is open', async () => {
    await closeEditors();
    const target = await createFile(
      '---\nalias: Nickname\n---\n# Aliased Target',
      ['aliased-target.md']
    );
    const source = await createFile('See [[]] here');
    await waitForNoteInFoamWorkspace(target.uri);
    const doc = await vscode.workspace.openTextDocument(
      toVsCodeUri(source.uri)
    );

    await withModifiedFoamConfiguration(
      'completion.linkFormat',
      'link',
      async () => {
        const item = await completeAt(
          doc,
          new vscode.Position(0, 'See [['.length),
          'aliased-target|Nickname'
        );
        await accept(item, doc);
      }
    );

    expect(doc.getText()).toBe('See [Nickname](aliased-target.md) here');

    await deleteFile(target);
    await deleteFile(source);
  });

  it('converts the link and puts the cursor after it in a text editor', async () => {
    await closeEditors();
    const target = await createFile('# Completion Target', [
      'completion-target-in-editor.md',
    ]);
    const source = await createFile('See [[]] here');
    await waitForNoteInFoamWorkspace(target.uri);
    const { doc, editor } = await showInEditor(source.uri);

    await withModifiedFoamConfiguration(
      'completion.linkFormat',
      'link',
      async () => {
        const item = await completeAt(
          doc,
          new vscode.Position(0, 'See [['.length),
          'completion-target-in-editor'
        );
        const edit = new vscode.WorkspaceEdit();
        edit.replace(
          doc.uri,
          item.range as vscode.Range,
          String(item.insertText)
        );
        await vscode.workspace.applyEdit(edit);
        // A text editor leaves the cursor at the end of the inserted text
        const afterInsert = 'See [[completion-target-in-editor'.length;
        editor.selection = new vscode.Selection(0, afterInsert, 0, afterInsert);
        await vscode.commands.executeCommand(
          item.command.command,
          ...(item.command.arguments ?? [])
        );
      }
    );

    const converted = 'See [Completion Target](completion-target-in-editor.md)';
    expect(doc.getText()).toBe(`${converted} here`);
    expect(editor.selection.active).toEqual(
      new vscode.Position(0, converted.length)
    );

    await deleteFile(target);
    await deleteFile(source);
  });
});

// Inserts the item as a text editor does, leaving the cursor at the end of
// the inserted text
const insertInEditor = async (
  editor: vscode.TextEditor,
  item: vscode.CompletionItem
) => {
  const range = item.range as vscode.Range;
  const text = String(item.insertText ?? item.label);
  const edit = new vscode.WorkspaceEdit();
  edit.replace(editor.document.uri, range, text);
  await vscode.workspace.applyEdit(edit);
  const end = range.start.translate(0, text.length);
  editor.selection = new vscode.Selection(end, end);
};

const typeInEditor = async (editor: vscode.TextEditor, text: string) => {
  const position = editor.selection.active;
  const edit = new vscode.WorkspaceEdit();
  edit.insert(editor.document.uri, position, text);
  await vscode.workspace.applyEdit(edit);
  const after = position.translate(0, text.length);
  editor.selection = new vscode.Selection(after, after);
};

describe('Moving the cursor after accepting a completion in a text editor', () => {
  it('puts the cursor after the closing brackets', async () => {
    await closeEditors();
    const target = await createFile('# Sprinkler', ['sprinkler.md']);
    const source = await createFile('See [[spr]] here');
    await waitForNoteInFoamWorkspace(target.uri);
    const { doc, editor } = await showInEditor(source.uri);

    const item = await completeAt(
      doc,
      new vscode.Position(0, 'See [[spr'.length),
      'sprinkler'
    );
    await insertInEditor(editor, item);
    await vscode.commands.executeCommand(
      item.command.command,
      ...(item.command.arguments ?? [])
    );

    expect(doc.getText()).toBe('See [[sprinkler]] here');
    expect(editor.selection.active).toEqual(
      new vscode.Position(0, 'See [[sprinkler]]'.length)
    );

    await deleteFile(target);
    await deleteFile(source);
  });

  // The editor types the commit character right after inserting the
  // completion, and it can reach Foam before the completion's command
  it('keeps the cursor after a # that committed a note before the command ran', async () => {
    await closeEditors();
    const target = await createFile('# Sprinkler', ['sprinkler.md']);
    const source = await createFile('See [[spr]] here');
    await waitForNoteInFoamWorkspace(target.uri);
    const { doc, editor } = await showInEditor(source.uri);

    const item = await completeAt(
      doc,
      new vscode.Position(0, 'See [[spr'.length),
      'sprinkler'
    );
    await insertInEditor(editor, item);
    await typeInEditor(editor, '#');
    await vscode.commands.executeCommand(
      item.command.command,
      ...(item.command.arguments ?? [])
    );

    expect(doc.getText()).toBe('See [[sprinkler#]] here');
    expect(editor.selection.active).toEqual(
      new vscode.Position(0, 'See [[sprinkler#'.length)
    );

    await deleteFile(target);
    await deleteFile(source);
  });

  it('keeps the cursor after a | that committed a section before the command ran', async () => {
    await closeEditors();
    const target = await createFile('# Hose\n\n## Setup', ['hose.md']);
    const source = await createFile('See [[hose#Set]] here');
    await waitForNoteInFoamWorkspace(target.uri);
    const { doc, editor } = await showInEditor(source.uri);

    const foam = await getFoamFromVSCode();
    const provider = new SectionCompletionProvider(foam.workspace);
    const sections = await provider.provideCompletionItems(
      doc,
      new vscode.Position(0, 'See [[hose#Set'.length)
    );
    const item = sections.items.find(i => i.label === 'Setup');
    await insertInEditor(editor, item);
    await typeInEditor(editor, '|');
    await vscode.commands.executeCommand(
      item.command.command,
      ...(item.command.arguments ?? [])
    );

    expect(doc.getText()).toBe('See [[hose#Setup|]] here');
    expect(editor.selection.active).toEqual(
      new vscode.Position(0, 'See [[hose#Setup|'.length)
    );

    await deleteFile(target);
    await deleteFile(source);
  });
});

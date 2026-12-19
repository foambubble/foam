/* @unit-ready */
import * as vscode from 'vscode';
import MarkdownIt from 'markdown-it';
import {
  Foam,
  FoamGraph,
  FoamWorkspace,
  createMarkdownParser,
} from '@foam/core';
import activate from './index';
import { CONFIG_EMBED_NOTE_TYPE } from './wikilink-embed';
import {
  createFile,
  deleteFile,
  readFile,
  withModifiedFoamConfiguration,
} from '../../../test/test-utils-vscode';
import { waitForExpect } from '../../../test/test-utils';

const parser = createMarkdownParser();
const MATH_NOTE = '# Formulas\n\nInline $x+1$.\n\n$$\nx^2\n$$\n\n#embed-math\n';

/**
 * Renders `source` through Foam's preview plugin, with `MATH_NOTE` in the
 * workspace, on an instance that VS Code's math extension also extends, as
 * the preview's is, until the render passes `expectations`. `source` itself
 * holds no math, so any KaTeX output comes from embedded content.
 */
async function expectPreview(
  source: string,
  expectations: (html: string) => void
): Promise<void> {
  const note = await createFile(MATH_NOTE, ['embed-math', 'formulas.md']);
  const workspace = new FoamWorkspace().set(
    parser.parse(note.uri, note.content)
  );
  const graph = FoamGraph.fromWorkspace(workspace);
  const context = { subscriptions: [] } as unknown as vscode.ExtensionContext;
  try {
    const preview = await activate(
      context,
      Promise.resolve({
        workspace,
        graph,
        services: { parser, dataStore: { read: readFile } },
      } as Foam)
    );
    await withModifiedFoamConfiguration(
      CONFIG_EMBED_NOTE_TYPE,
      'full-inline',
      async () => {
        const md = preview.extendMarkdownIt(MarkdownIt({ html: true }));
        vscode.extensions
          .getExtension('vscode.markdown-math')!
          .exports.extendMarkdownIt(md);
        await waitForExpect(() => expectations(md.render(source)));
      }
    );
  } finally {
    context.subscriptions.forEach(d => d.dispose());
    graph.dispose();
    await deleteFile(note);
  }
}

describe('Math in embedded notes', () => {
  // The preview activates every markdown-it plugin extension before it
  // renders anything; do the same here.
  beforeAll(async () => {
    await vscode.extensions.getExtension('vscode.markdown-math')?.activate();
  });

  it('renders inline and display math from an embedded note', async () => {
    await expectPreview('![[formulas]]', html => {
      expect(html).toContain('class="katex"');
      expect(html).toContain('katex-display');
      expect(html).not.toContain('katex-error');
      expect(html).not.toContain('$x+1$');
    });
  });

  it('renders math in foam-query body cells', async () => {
    await expectPreview(
      '```foam-query\nfilter: "#embed-math"\nselect: [body]\n```',
      html => {
        expect(html).toContain('class="katex"');
        expect(html).not.toContain('$x+1$');
      }
    );
  });
});

/*global markdownit:readonly*/

import * as vscode from 'vscode';
import { Config, Foam, URI, createRenderContext } from '@foam/core';
import { fromVsCodeUri, toVsCodeUri } from '../../utils/vsc-utils';
import { createFoamMarkdownIt } from './foam-markdown-it';
import { createVsCodeLinkResolver } from './link-resolvers';
import { getFoamVsCodeConfig } from '../../config';
import { isVirtualWorkspace } from '../../services/editor';
import { CONFIG_EMBED_NOTE_TYPE } from './wikilink-embed';
import { CONFIG_FOOTNOTES_ENABLE } from '../navigation/navigation-provider';

export default async function activate(
  context: vscode.ExtensionContext,
  foamPromise: Promise<Foam>
) {
  const foam = await foamPromise;

  context.subscriptions.push(
    foam.workspace.onDidAdd(() =>
      vscode.commands.executeCommand('markdown.preview.refresh')
    ),
    foam.workspace.onDidUpdate(() =>
      vscode.commands.executeCommand('markdown.preview.refresh')
    ),
    foam.workspace.onDidDelete(() =>
      vscode.commands.executeCommand('markdown.preview.refresh')
    )
  );

  return {
    extendMarkdownIt: (md: markdownit) => {
      const ws = foam.workspace;
      const graph = foam.graph;
      const parser = foam.services.parser;

      const renderContext = createRenderContext();

      const getCurrentResource = () => {
        const stack = renderContext.current();
        if (stack.length > 0) {
          return ws.find(stack[stack.length - 1]) ?? null;
        }
        const editor = vscode.window.activeTextEditor;
        return editor ? ws.find(fromVsCodeUri(editor.document.uri)) : null;
      };

      return createFoamMarkdownIt(
        {
          workspace: ws,
          graph,
          parser,
          linkResolver: createVsCodeLinkResolver(),
          directoryMode: Config.getLinksDirectoryMode(),
          getCurrentResource,
          isTrusted: () => vscode.workspace.isTrusted,
          // VS Code's preview resolves a leading-slash href against the
          // workspace root.
          toHref: (uri: URI) =>
            encodeURI(
              `/${vscode.workspace.asRelativePath(toVsCodeUri(uri), false)}`
            ),
          isVirtualWorkspace: () => isVirtualWorkspace(),
          getEmbedNoteType: () =>
            getFoamVsCodeConfig<string>(CONFIG_EMBED_NOTE_TYPE),
          // VS Code builds the preview engine once, so this is read once:
          // a change takes effect after a window reload.
          footnotes: getFoamVsCodeConfig<boolean>(
            CONFIG_FOOTNOTES_ENABLE,
            true
          ),
          renderContext,
          // VS Code adds its own rules and later extensions' plugins to `md`
          // after this returns.
          createInnerMd: () => withoutSourceMap(md),
        },
        md
      );
    },
  };
}

/**
 * VS Code's preview syncs scrolling through the `data-line` attribute and
 * `code-line` class on block tokens, read as lines of the open document;
 * embedded content's line numbers index another note.
 */
function withoutSourceMap(md: markdownit): markdownit {
  const inner: markdownit = Object.create(md);
  inner.render = (src: string, env: any = {}) => {
    const tokens = md.parse(src, env);
    for (const token of tokens) {
      token.attrs =
        token.attrs?.filter(([name]) => name !== 'data-line') ?? null;
      const classes = token
        .attrGet('class')
        ?.split(' ')
        .filter(c => c !== 'code-line');
      if (classes?.length) {
        token.attrSet('class', classes.join(' '));
      } else if (classes) {
        token.attrs = token.attrs!.filter(([name]) => name !== 'class');
      }
    }
    return md.renderer.render(tokens, md.options, env);
  };
  return inner;
}

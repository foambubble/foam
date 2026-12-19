import { uniqWith } from 'lodash';
import * as vscode from 'vscode';
import { fromVsCodeUri, toVsCodeRange } from '../../utils/vsc-utils';
import { ConfigurationMonitor, monitorFoamVsCodeConfig } from '../../config';
import { ResourceLink, ResourceParser } from '@foam/core';
import { Foam } from '@foam/core';
import { FoamWorkspace } from '@foam/core';
import { Range } from '@foam/core';
import { FoamGraph } from '@foam/core';
import { OPEN_COMMAND } from './open-resource';
import { getContentCacheFor } from '../../services/content-cache';
import { CREATE_NOTE_COMMAND } from '../notes/create-note';
import { commandAsURI } from '../../utils/commands';
import { Location } from '@foam/core';
import {
  getNoteTooltip,
  getFoamDocSelectors,
  FOAM_TOOLTIP_TRUSTED_COMMANDS,
} from '../../services/editor';
import { isSome } from '@foam/core';

export const CONFIG_KEY = 'links.hover.enable';

export default async function activate(
  context: vscode.ExtensionContext,
  foamPromise: Promise<Foam>
) {
  const isHoverEnabled: ConfigurationMonitor<boolean> =
    monitorFoamVsCodeConfig(CONFIG_KEY);

  const foam = await foamPromise;

  context.subscriptions.push(
    isHoverEnabled,
    vscode.languages.registerHoverProvider(
      getFoamDocSelectors(),
      new HoverProvider(
        isHoverEnabled,
        foam.workspace,
        foam.graph,
        foam.services.parser
      )
    )
  );
}

export class HoverProvider implements vscode.HoverProvider {
  constructor(
    private isHoverEnabled: () => boolean,
    private workspace: FoamWorkspace,
    private graph: FoamGraph,
    private parser: ResourceParser
  ) {}

  async provideHover(
    document: vscode.TextDocument,
    position: vscode.Position,
    token: vscode.CancellationToken
  ): Promise<vscode.Hover | undefined> {
    if (!this.isHoverEnabled()) {
      return undefined;
    }

    const startResource = this.parser.parse(
      fromVsCodeUri(document.uri),
      document.getText()
    );

    const targetLink: ResourceLink | undefined = startResource.links.find(
      link =>
        Range.containsPosition(link.range, {
          line: position.line,
          character: position.character,
        })
    );
    if (!targetLink) {
      return undefined;
    }

    const documentUri = fromVsCodeUri(document.uri);
    const targetUri = this.workspace.resolveLink(startResource, targetLink);
    const sources = uniqWith(
      this.graph
        .getBacklinks(targetUri)
        .filter(link => !link.source.isEqual(documentUri))
        .map(link => link.source),
      (u1, u2) => u1.isEqual(u2)
    );

    const links = sources.slice(0, 10).map(ref => {
      const command = commandAsURI(OPEN_COMMAND.forURI(ref));
      return `- [${this.workspace.get(ref).title}](${command.toString()})`;
    });

    const notes = `note${sources.length > 1 ? 's' : ''}`;
    const references = getNoteTooltip(
      [
        `Also referenced in ${sources.length} ${notes}:`,
        ...links,
        links.length === sources.length ? '' : '- ...',
      ].join('\n')
    );

    let mdContent = null;
    if (!targetUri.isPlaceholder()) {
      const content = await getContentCacheFor(this.workspace).readAsMarkdown(
        targetUri
      );

      mdContent = isSome(content)
        ? getNoteTooltip(content)
        : this.workspace.get(targetUri).title;
    }

    const command = CREATE_NOTE_COMMAND.forPlaceholder(
      Location.forObjectWithRange(documentUri, targetLink),
      this.workspace.defaultExtension,
      {
        askForTemplate: true,
        onFileExists: 'open',
      }
    );
    const newNoteFromTemplate = new vscode.MarkdownString(
      `[Create note from template for '${targetUri.getBasename()}'](${commandAsURI(
        command
      ).toString()})`
    );
    newNoteFromTemplate.isTrusted = {
      enabledCommands: FOAM_TOOLTIP_TRUSTED_COMMANDS,
    };

    const hover: vscode.Hover = {
      contents: [
        mdContent,
        sources.length > 0 ? references : null,
        targetUri.isPlaceholder() ? newNoteFromTemplate : null,
      ] as vscode.MarkdownString[],
      range: toVsCodeRange(targetLink.range),
    };
    return hover;
  }
}

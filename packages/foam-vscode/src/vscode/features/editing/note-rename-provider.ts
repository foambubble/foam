import * as vscode from 'vscode';
import { Foam, Logger, MarkdownLink, Position, Range, URI } from '@foam/core';
import {
  fromVsCodeUri,
  toVsCodeRange,
  toVsCodeUri,
} from '../../utils/vsc-utils';

export default async function activate(
  context: vscode.ExtensionContext,
  foamPromise: Promise<Foam>
) {
  const foam = await foamPromise;

  context.subscriptions.push(
    vscode.languages.registerRenameProvider(
      'markdown',
      new NoteRenameProvider(foam)
    )
  );
}

/**
 * Renames the note a wikilink points at. The edit is the file rename alone:
 * the links are left to whatever handles a file rename.
 */
export class NoteRenameProvider implements vscode.RenameProvider {
  constructor(private foam: Foam) {}

  async prepareRename(
    document: vscode.TextDocument,
    position: vscode.Position,
    _token: vscode.CancellationToken
  ): Promise<{ range: vscode.Range; placeholder: string }> {
    const target = this.getNoteAtPosition(document, position);
    if (!target) {
      throw new Error('Cannot rename: cursor is not on a note');
    }
    return {
      range: toVsCodeRange(target.range),
      placeholder: document.getText(toVsCodeRange(target.range)),
    };
  }

  provideRenameEdits(
    document: vscode.TextDocument,
    position: vscode.Position,
    newName: string,
    _token: vscode.CancellationToken
  ): vscode.ProviderResult<vscode.WorkspaceEdit> {
    const target = this.getNoteAtPosition(document, position);
    if (!target) {
      throw new Error('Cannot rename: cursor is not on a note');
    }

    const newUri = target.uri.withName(newName);
    Logger.info(
      `Renaming note "${target.uri.toFsPath()}" to "${newUri.toFsPath()}"`
    );

    const edit = new vscode.WorkspaceEdit();
    edit.renameFile(toVsCodeUri(target.uri), toVsCodeUri(newUri));
    return edit;
  }

  private getNoteAtPosition(
    document: vscode.TextDocument,
    position: vscode.Position
  ): { uri: URI; range: Range } | undefined {
    const uri = fromVsCodeUri(document.uri);
    const known = this.foam.workspace.find(uri);
    if (known?.type !== 'note' || !known.uri.isEqual(uri)) {
      return undefined;
    }
    const resource = this.foam.services.parser.parse(uri, document.getText());
    const foamPosition = Position.create(position.line, position.character);
    const link = resource.links.find(l =>
      Range.containsPosition(l.range, foamPosition)
    );
    const targetRange = link && MarkdownLink.getTargetRange(link);
    if (!targetRange || !Range.containsPosition(targetRange, foamPosition)) {
      return undefined;
    }
    const resolved = this.foam.workspace.resolveLink(resource, link);
    if (resolved.isPlaceholder()) {
      return undefined;
    }
    const target = resolved.with({ fragment: '' });
    const range = nameRange(document, targetRange, target);
    if (!sameName(document.getText(toVsCodeRange(range)), target.getName())) {
      return undefined;
    }
    return { uri: target, range };
  }
}

const sameName = (one: string, other: string) =>
  one.toLocaleLowerCase() === other.toLocaleLowerCase();

function nameRange(
  document: vscode.TextDocument,
  target: Range,
  uri: URI
): Range {
  const text = document.getText(toVsCodeRange(target));
  const afterFolder = text.lastIndexOf('/') + 1;
  const suffix = text.slice(text.length - uri.getExtension().length);
  const extension = sameName(suffix, uri.getExtension())
    ? uri.getExtension().length
    : 0;
  return Range.create(
    target.start.line,
    target.start.character + afterFolder,
    target.end.line,
    target.end.character - extension
  );
}

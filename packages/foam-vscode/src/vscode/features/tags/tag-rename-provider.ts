import * as vscode from 'vscode';
import { Foam } from '@foam/core';
import { TagEdit } from '@foam/core';
import {
  fromVsCodeUri,
  toVsCodeRange,
  toVsCodeWorkspaceEdit,
} from '../../utils/vsc-utils';
import { Logger } from '@foam/core';
import { Position } from '@foam/core';

export default async function activate(
  context: vscode.ExtensionContext,
  foamPromise: Promise<Foam>
) {
  const foam = await foamPromise;
  const provider = new TagRenameProvider(foam);

  context.subscriptions.push(
    vscode.languages.registerRenameProvider('markdown', provider)
  );
}

export class TagRenameProvider implements vscode.RenameProvider {
  constructor(private foam: Foam) {}

  prepareRename(
    document: vscode.TextDocument,
    position: vscode.Position,
    token: vscode.CancellationToken
  ): vscode.ProviderResult<
    vscode.Range | { range: vscode.Range; placeholder: string }
  > {
    const fileUri = fromVsCodeUri(document.uri);
    const foamPosition = Position.create(position.line, position.character);
    const tagLabel = TagEdit.getTagAtPosition(
      this.foam.tags,
      fileUri,
      foamPosition
    );

    if (!tagLabel) {
      throw new Error('Cannot rename: cursor is not on a tag');
    }

    const tagLocations = this.foam.tags.tags.get(tagLabel) ?? [];
    for (const location of tagLocations) {
      if (location.uri.toString() !== fileUri.toString()) {
        continue;
      }

      const range = location.range;
      const positionInRange =
        (position.line === range.start.line &&
          position.character >= range.start.character &&
          position.line === range.end.line &&
          position.character <= range.end.character) ||
        (position.line > range.start.line && position.line < range.end.line);

      if (positionInRange) {
        return {
          range: toVsCodeRange(range),
          placeholder: tagLabel,
        };
      }
    }

    throw new Error('Cannot rename: tag range not found');
  }

  provideRenameEdits(
    document: vscode.TextDocument,
    position: vscode.Position,
    newName: string,
    token: vscode.CancellationToken
  ): vscode.ProviderResult<vscode.WorkspaceEdit> {
    const fileUri = fromVsCodeUri(document.uri);
    const foamPosition = Position.create(position.line, position.character);
    const oldTagLabel = TagEdit.getTagAtPosition(
      this.foam.tags,
      fileUri,
      foamPosition
    );

    if (!oldTagLabel) {
      throw new Error('Cannot rename: cursor is not on a tag');
    }

    const cleanNewName = newName.startsWith('#')
      ? newName.substring(1)
      : newName;

    const validation = TagEdit.validateTagRename(
      this.foam.tags,
      oldTagLabel,
      cleanNewName
    );

    if (!validation.isValid) {
      throw new Error(validation.message);
    }

    if (validation.isMerge) {
      throw new Error(
        `Tag "${cleanNewName}" already exists. Use "Foam: Rename Tag" command to merge tags.`
      );
    }

    try {
      const tagEditResult = TagEdit.createRenameTagEdits(
        this.foam.tags,
        oldTagLabel,
        cleanNewName
      );

      const workspaceEdit = toVsCodeWorkspaceEdit(
        tagEditResult.edits,
        this.foam.workspace
      );

      Logger.info(
        `Renaming tag "${oldTagLabel}" to "${cleanNewName}" (${tagEditResult.totalOccurrences} occurrences)`
      );

      return workspaceEdit;
    } catch (error) {
      Logger.error('Error during tag rename operation:', error);
      throw new Error(
        `Failed to rename tag: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }
}

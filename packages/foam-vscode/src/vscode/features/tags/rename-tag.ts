import * as vscode from 'vscode';
import { Foam } from '@foam/core';
import { TagEdit } from '@foam/core';
import { TagItem } from './tags-explorer';
import { fromVsCodeUri, toVsCodeWorkspaceEdit } from '../../utils/vsc-utils';
import { Logger } from '@foam/core';
import { Position } from '@foam/core';

export const RENAME_TAG_COMMAND = {
  command: 'foam-vscode.rename-tag',
  title: 'Foam: Rename Tag',
};

export default async function activate(
  context: vscode.ExtensionContext,
  foamPromise: Promise<Foam>
) {
  const foam = await foamPromise;

  context.subscriptions.push(
    vscode.commands.registerCommand(
      RENAME_TAG_COMMAND.command,
      async (tagLabelOrItem?: string | TagItem, newTagName?: string) => {
        try {
          await executeRenameTag(foam, tagLabelOrItem, newTagName);
        } catch (error) {
          Logger.error('Error executing rename tag command:', error);
          vscode.window.showErrorMessage(
            `Failed to rename tag: ${error instanceof Error ? error.message : String(error)}`
          );
        }
      }
    )
  );
}

async function executeRenameTag(
  foam: Foam,
  tagLabelOrItem?: string | TagItem,
  newTagName?: string
): Promise<void> {
  let tagLabel: string | undefined;

  if (typeof tagLabelOrItem === 'string') {
    tagLabel = tagLabelOrItem;
  } else if (
    tagLabelOrItem &&
    typeof tagLabelOrItem === 'object' &&
    'tag' in tagLabelOrItem
  ) {
    tagLabel = tagLabelOrItem.tag;
  } else {
    const activeEditor = vscode.window.activeTextEditor;
    if (activeEditor && activeEditor.document.languageId === 'markdown') {
      const vsPosition = activeEditor.selection.active;
      const fileUri = fromVsCodeUri(activeEditor.document.uri);
      const position = Position.create(vsPosition.line, vsPosition.character);

      tagLabel = TagEdit.getTagAtPosition(foam.tags, fileUri, position);
    }
  }

  if (!tagLabel) {
    const allTags = Array.from(foam.tags.tags.keys()).sort();

    if (allTags.length === 0) {
      vscode.window.showInformationMessage('No tags found in workspace.');
      return;
    }

    tagLabel = await vscode.window.showQuickPick(allTags, {
      title: 'Select a tag to rename',
      placeHolder: 'Choose a tag to rename...',
    });

    if (!tagLabel) {
      return;
    }
  }

  let finalNewTagName = newTagName;

  if (finalNewTagName) {
    const cleanValue = finalNewTagName.startsWith('#')
      ? finalNewTagName.substring(1)
      : finalNewTagName;

    const validation = TagEdit.validateTagRename(
      foam.tags,
      tagLabel!,
      cleanValue
    );
    if (!validation.isValid) {
      throw new Error(validation.message);
    }

    if (validation.isMerge) {
      const confirmed = await vscode.window.showWarningMessage(
        `Tag "${cleanValue}" already exists (${
          validation.targetOccurrences
        } occurrence${
          validation.targetOccurrences !== 1 ? 's' : ''
        }). Merge "${tagLabel}" (${validation.sourceOccurrences} occurrence${
          validation.sourceOccurrences !== 1 ? 's' : ''
        }) into it?`,
        { modal: true },
        'Merge Tags'
      );

      if (confirmed !== 'Merge Tags') {
        throw new Error('Tag merge cancelled by user');
      }
    }
  }

  if (!finalNewTagName) {
    const currentOccurrences = foam.tags.tags.get(tagLabel)?.length ?? 0;
    finalNewTagName = await vscode.window.showInputBox({
      title: `Rename tag "${tagLabel}"`,
      prompt: `Enter new name for tag "${tagLabel}" (${currentOccurrences} occurrence${
        currentOccurrences !== 1 ? 's' : ''
      })`,
      value: tagLabel,
      validateInput: (value: string) => {
        const validation = TagEdit.validateTagRename(
          foam.tags,
          tagLabel!,
          value
        );

        if (!validation.isValid) {
          return validation.message;
        }

        if (validation.isMerge) {
          return {
            message: `Will merge into existing tag: ${value} - ${
              validation.targetOccurrences
            } occurrence${validation.targetOccurrences !== 1 ? 's' : ''}`,
            severity: vscode.InputBoxValidationSeverity.Info,
          };
        }

        return undefined;
      },
    });

    if (!finalNewTagName) {
      return;
    }
  }

  const cleanNewName = finalNewTagName.startsWith('#')
    ? finalNewTagName.substring(1)
    : finalNewTagName;

  const finalValidation = TagEdit.validateTagRename(
    foam.tags,
    tagLabel,
    cleanNewName
  );

  if (!finalValidation.isValid) {
    throw new Error(finalValidation.message);
  }

  const childTags = TagEdit.findChildTags(foam.tags, tagLabel);
  const hasChildren = childTags.length > 0;
  let useHierarchicalRename = false;

  if (hasChildren) {
    const childList = childTags.map(tag => `• ${tag}`).join('\n');
    const choice = await vscode.window.showWarningMessage(
      `Tag "${tagLabel}" has ${childTags.length} child tag${
        childTags.length !== 1 ? 's' : ''
      }:\n\n${childList}\n\nHow would you like to proceed?`,
      { modal: true },
      'Rename Only Parent',
      'Rename All (Parent + Children)'
    );

    if (choice === 'Rename All (Parent + Children)') {
      useHierarchicalRename = true;
    } else if (choice !== 'Rename Only Parent') {
      return;
    }
  }

  if (finalValidation.isMerge) {
    const confirmed = await vscode.window.showWarningMessage(
      `Tag "${cleanNewName}" already exists (${
        finalValidation.targetOccurrences
      } occurrence${
        finalValidation.targetOccurrences !== 1 ? 's' : ''
      }). Merge "${tagLabel}" (${finalValidation.sourceOccurrences} occurrence${
        finalValidation.sourceOccurrences !== 1 ? 's' : ''
      }) into it?`,
      { modal: true },
      'Merge Tags'
    );

    if (confirmed !== 'Merge Tags') {
      return;
    }
  }

  await performTagRename(foam, tagLabel, cleanNewName, useHierarchicalRename);
}

async function performTagRename(
  foam: Foam,
  oldTagLabel: string,
  newTagLabel: string,
  useHierarchicalRename: boolean = false
): Promise<void> {
  const tagEditResult = useHierarchicalRename
    ? TagEdit.createHierarchicalRenameEdits(foam.tags, oldTagLabel, newTagLabel)
    : TagEdit.createRenameTagEdits(foam.tags, oldTagLabel, newTagLabel);

  if (tagEditResult.totalOccurrences === 0) {
    vscode.window.showWarningMessage(
      `No occurrences of tag "${oldTagLabel}" found.`
    );
    return;
  }

  const workspaceEdit = toVsCodeWorkspaceEdit(
    tagEditResult.edits,
    foam.workspace
  );

  const success = await vscode.workspace.applyEdit(workspaceEdit);

  if (success) {
    const uniqueFiles = new Set(
      tagEditResult.edits.map(edit => edit.uri.toString())
    ).size;
    const occurrences = tagEditResult.totalOccurrences;

    Logger.info(
      `Successfully renamed tag "${oldTagLabel}" to "${newTagLabel}" (${occurrences} occurrences across ${uniqueFiles} files)`
    );

    vscode.window.showInformationMessage(
      `Renamed tag "${oldTagLabel}" to "${newTagLabel}" (${occurrences} occurrence${
        occurrences !== 1 ? 's' : ''
      } across ${uniqueFiles} file${uniqueFiles !== 1 ? 's' : ''})`
    );
  } else {
    throw new Error('Failed to apply workspace edits');
  }
}

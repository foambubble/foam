import * as vscode from 'vscode';
import { Foam } from '@foam/core';
import { TagItem } from './tags-explorer';

export const SEARCH_TAG_COMMAND = {
  command: 'foam-vscode.search-tag',
  title: 'Foam: Search Tag',
};

/**
 * A regex source matching `tagLabel` (given without `#`) as an inline tag and
 * in front matter `tags`, as an inline array or a list.
 */
export function generateTagSearchPattern(tagLabel: string): string {
  const escapedTag = tagLabel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  // `\b` only holds next to a word character
  const start = /^[\p{L}\p{N}_]/u.test(tagLabel) ? '\\b' : '';
  const end = /[\p{L}\p{N}_]$/u.test(tagLabel) ? '\\b' : '';

  return `#${escapedTag}${end}|tags:.*?${start}${escapedTag}${end}|^\\s*-\\s+${escapedTag}${end}\\s*$`;
}

export default async function activate(
  context: vscode.ExtensionContext,
  foamPromise: Promise<Foam>
) {
  const foam = await foamPromise;

  context.subscriptions.push(
    vscode.commands.registerCommand(
      SEARCH_TAG_COMMAND.command,
      async (tagLabelOrItem?: string | TagItem) => {
        let tagLabel: string | undefined;

        if (typeof tagLabelOrItem === 'string') {
          tagLabel = tagLabelOrItem;
        } else if (
          tagLabelOrItem &&
          typeof tagLabelOrItem === 'object' &&
          'tag' in tagLabelOrItem
        ) {
          tagLabel = tagLabelOrItem.tag;
        }

        if (!tagLabel) {
          const allTags = Array.from(foam.tags.tags.keys()).sort();
          if (allTags.length === 0) {
            vscode.window.showInformationMessage('No tags found in workspace.');
            return;
          }

          tagLabel = await vscode.window.showQuickPick(allTags, {
            title: 'Select a tag to search',
            placeHolder: 'Choose a tag to search for...',
          });

          if (!tagLabel) {
            return;
          }
        }

        const searchPattern = generateTagSearchPattern(tagLabel);

        await vscode.commands.executeCommand('workbench.action.findInFiles', {
          query: searchPattern,
          triggerSearch: true,
          matchWholeWord: false,
          isCaseSensitive: true,
          isRegex: true,
        });
      }
    )
  );
}

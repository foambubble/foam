import { window, workspace } from 'vscode';
import { findSelectionContent, getCurrentEditorDirectory } from './editor';
import { UserCancelledOperation } from './errors';
import { VariableProvider } from '@foam/core';

export type { VariableProvider };

/**
 * Resolves FOAM_TITLE with an input box, FOAM_SELECTED_TEXT from the active
 * editor's selection, and FOAM_CURRENT_DIR from the active editor's directory.
 */
export class VsCodeVariableProvider implements VariableProvider {
  async resolveTitle(): Promise<string> {
    const title = await window.showInputBox({
      prompt: `Enter a title for the new note`,
      value: 'Title of my New Note',
      validateInput: value =>
        value.trim().length === 0 ? 'Please enter a title' : undefined,
    });
    if (title === undefined) {
      throw new UserCancelledOperation('User did not provide a note title');
    }
    return title;
  }

  resolveSelectedText(): string {
    return findSelectionContent()?.content ?? '';
  }

  resolveCurrentDir(): string {
    try {
      return getCurrentEditorDirectory().path;
    } catch {
      const firstFolder = workspace.workspaceFolders?.[0];
      if (firstFolder) {
        return firstFolder.uri.path;
      }
      throw new Error('No workspace is open');
    }
  }
}

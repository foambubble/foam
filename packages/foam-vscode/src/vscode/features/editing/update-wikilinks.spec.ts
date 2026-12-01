/* @unit-ready */

import * as vscode from 'vscode';
import { toVsCodeUri } from '../../utils/vsc-utils';
import {
  cleanWorkspace,
  closeEditors,
  createFile,
  showInEditor,
  waitForNoteInFoamWorkspace,
  withModifiedFoamConfiguration,
} from '../../../test/test-utils-vscode';

describe('Update wikilink definitions', () => {
  beforeEach(async () => {
    await cleanWorkspace();
    await closeEditors();
  });

  afterEach(async () => {
    await cleanWorkspace();
    await closeEditors();
  });

  it('appends a new definition without adding a blank line to the definition block', async () => {
    const doc1 = await createFile('# First', ['doc1.md']);
    const doc2 = await createFile('# Second', ['doc2.md']);
    const doc3 = await createFile('# Third', ['doc3.md']);
    const source = await createFile(`[[doc1]] [[doc2]] [[doc3]]

[doc1]: doc1 "First"
[doc2]: doc2 "Second"
`);

    await waitForNoteInFoamWorkspace(doc1.uri);
    await waitForNoteInFoamWorkspace(doc2.uri);
    await waitForNoteInFoamWorkspace(doc3.uri);
    await waitForNoteInFoamWorkspace(source.uri);
    const { editor } = await showInEditor(source.uri);

    await withModifiedFoamConfiguration(
      'edit.linkReferenceDefinitions',
      'withoutExtensions',
      async () => {
        await vscode.commands.executeCommand(
          'foam-vscode.update-wikilink-definitions'
        );
      }
    );

    expect(editor.document.getText()).toBe(`[[doc1]] [[doc2]] [[doc3]]

[doc1]: doc1 "First"
[doc2]: doc2 "Second"
[doc3]: doc3 "Third"
`);
  });

  it('updates the definitions of the note being saved, not the active note', async () => {
    const target = await createFile('# Target', ['target.md']);
    const active = await createFile('[[target]]\n', ['active.md']);
    const saved = await createFile('', ['saved.md']);
    await waitForNoteInFoamWorkspace(target.uri);
    const { editor } = await showInEditor(active.uri);
    const document = await vscode.workspace.openTextDocument(
      toVsCodeUri(saved.uri)
    );
    const edit = new vscode.WorkspaceEdit();
    edit.insert(document.uri, new vscode.Position(0, 0), '[[target]]\n');
    await vscode.workspace.applyEdit(edit);

    await withModifiedFoamConfiguration(
      'edit.linkReferenceDefinitions',
      'withoutExtensions',
      async () => {
        await document.save();
      }
    );

    expect(document.getText()).toContain('[target]: target "Target"');
    expect(editor.document.getText()).toBe('[[target]]\n');
  });

  it('updates the definitions of a note saved while no text editor is active', async () => {
    const target = await createFile('# Target', ['target.md']);
    const saved = await createFile('', ['saved.md']);
    await waitForNoteInFoamWorkspace(target.uri);
    const document = await vscode.workspace.openTextDocument(
      toVsCodeUri(saved.uri)
    );
    const edit = new vscode.WorkspaceEdit();
    edit.insert(document.uri, new vscode.Position(0, 0), '[[target]]\n');
    await vscode.workspace.applyEdit(edit);
    expect(vscode.window.activeTextEditor).toBeUndefined();

    await withModifiedFoamConfiguration(
      'edit.linkReferenceDefinitions',
      'withoutExtensions',
      async () => {
        await document.save();
      }
    );

    expect(document.getText()).toContain('[target]: target "Target"');
  });
});

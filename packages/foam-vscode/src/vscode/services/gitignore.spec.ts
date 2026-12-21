import * as vscode from 'vscode';
import { bootstrap, Foam } from '@foam/core';
import { wait, waitForExpect } from '../../test/test-utils';
import {
  cleanWorkspace,
  closeEditors,
  createFile,
  foundByTyping,
  getFoamFromVSCode,
  showInEditor,
  withModifiedConfiguration,
} from '../../test/test-utils-vscode';
import { fromVsCodeUri, toVsCodeUri } from '../utils/vsc-utils';
import { WikilinkCompletionProvider } from '../features/navigation/link-completion';
import { createMatcherAndDataStoreFromSettings } from './editor';

const askedToReloadForGitignore = expect.stringMatching(/updated \.gitignore/);
const askedToReloadForSettings = expect.stringMatching(/updated settings/);

async function loadFoam(): Promise<Foam> {
  const { matcher, dataStore } = await createMatcherAndDataStoreFromSettings();
  return bootstrap({
    roots: vscode.workspace.workspaceFolders!.map(f => fromVsCodeUri(f.uri)),
    matcher,
    dataStore,
  });
}

async function notesOfferedAfterBrackets(foam: Foam) {
  const { uri } = await createFile('[[', ['typing.md']);
  const { doc } = await showInEditor(uri);
  const completions = await new WikilinkCompletionProvider(
    foam.workspace,
    foam.graph
  ).provideCompletionItems(doc, new vscode.Position(0, 2));
  return (completions?.items ?? []).filter(
    item => item.kind === vscode.CompletionItemKind.File
  );
}

describe('gitignored files in the workspace', () => {
  it('leaves them out when explorer.excludeGitIgnore is on', async () => {
    await createFile('generated/\n', ['.gitignore']);
    const hidden = await createFile('# Hidden', ['generated', 'hidden.md']);
    const visible = await createFile('# Visible\n\n[[hidden]]\n', [
      'visible.md',
    ]);
    try {
      await withModifiedConfiguration(
        'explorer.excludeGitIgnore',
        true,
        async () => {
          const foam = await loadFoam();
          try {
            expect(foam.workspace.find(hidden.uri)).toBeNull();
            expect(foam.workspace.find(visible.uri)).not.toBeNull();
            expect(
              foam.graph
                .getLinks(visible.uri)
                .map(l => l.target.isPlaceholder())
            ).toEqual([true]);
            const notes = await notesOfferedAfterBrackets(foam);
            expect(notes.some(item => foundByTyping(item, 'visible'))).toBe(
              true
            );
            expect(notes.some(item => foundByTyping(item, 'hidden'))).toBe(
              false
            );
          } finally {
            foam.dispose();
          }
        }
      );
    } finally {
      await closeEditors();
      await cleanWorkspace();
    }
  });

  it('keeps them when explorer.excludeGitIgnore is off', async () => {
    await createFile('generated/\n', ['.gitignore']);
    const hidden = await createFile('# Hidden', ['generated', 'hidden.md']);
    const foam = await loadFoam();
    try {
      expect(foam.workspace.find(hidden.uri)).not.toBeNull();
      const notes = await notesOfferedAfterBrackets(foam);
      expect(notes.some(item => foundByTyping(item, 'hidden'))).toBe(true);
    } finally {
      foam.dispose();
      await closeEditors();
      await cleanWorkspace();
    }
  });
});

describe('reloading after a gitignore change', () => {
  it('asks to reload the window when a .gitignore is created, changed or deleted', async () => {
    await getFoamFromVSCode();
    try {
      await withModifiedConfiguration(
        'explorer.excludeGitIgnore',
        true,
        async () => {
          const info = vi.spyOn(vscode.window, 'showInformationMessage');
          try {
            const gitignore = await createFile('a.md\n', ['.gitignore']);
            await waitForExpect(
              () =>
                expect(info).toHaveBeenCalledWith(askedToReloadForGitignore),
              5000
            );

            info.mockClear();
            await vscode.workspace.fs.writeFile(
              toVsCodeUri(gitignore.uri),
              new TextEncoder().encode('b.md\n')
            );
            await waitForExpect(
              () =>
                expect(info).toHaveBeenCalledWith(askedToReloadForGitignore),
              5000
            );

            info.mockClear();
            await vscode.workspace.fs.delete(toVsCodeUri(gitignore.uri));
            await waitForExpect(
              () =>
                expect(info).toHaveBeenCalledWith(askedToReloadForGitignore),
              5000
            );
          } finally {
            info.mockRestore();
          }
        }
      );
    } finally {
      await cleanWorkspace();
    }
  });

  it('says nothing about a .gitignore in a folder foam.files.exclude leaves out', async () => {
    await getFoamFromVSCode();
    try {
      await withModifiedConfiguration(
        'explorer.excludeGitIgnore',
        true,
        async () => {
          const info = vi.spyOn(vscode.window, 'showInformationMessage');
          try {
            await createFile('*\n', ['node_modules', 'pkg', '.gitignore']);
            await wait(1500);
            expect(info).not.toHaveBeenCalledWith(askedToReloadForGitignore);
          } finally {
            info.mockRestore();
          }
        }
      );
    } finally {
      await cleanWorkspace();
    }
  });

  it('asks to reload the window when explorer.excludeGitIgnore is turned on or off', async () => {
    await getFoamFromVSCode();
    const info = vi.spyOn(vscode.window, 'showInformationMessage');
    try {
      await withModifiedConfiguration(
        'explorer.excludeGitIgnore',
        true,
        async () => {
          await waitForExpect(
            () => expect(info).toHaveBeenCalledWith(askedToReloadForSettings),
            5000
          );
          info.mockClear();
        }
      );
      await waitForExpect(
        () => expect(info).toHaveBeenCalledWith(askedToReloadForSettings),
        5000
      );
    } finally {
      info.mockRestore();
    }
  });

  it('says nothing about a .gitignore change while explorer.excludeGitIgnore is off', async () => {
    await getFoamFromVSCode();
    const info = vi.spyOn(vscode.window, 'showInformationMessage');
    try {
      await createFile('a.md\n', ['.gitignore']);
      await wait(1500);
      expect(info).not.toHaveBeenCalledWith(askedToReloadForGitignore);
    } finally {
      info.mockRestore();
      await cleanWorkspace();
    }
  });
});

import { chmodSync } from 'fs';
import * as vscode from 'vscode';
import { bootstrap, Foam } from '@foam/core';
import { waitForExpect } from '../../test/test-utils';
import {
  cleanWorkspace,
  closeEditors,
  createFile,
  foundByTyping,
  getFoamFromVSCode,
  showInEditor,
  withModifiedConfiguration,
} from '../../test/test-utils-vscode';
import { fromVsCodeUri } from '../utils/vsc-utils';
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
  it('leaves them out when foam.files.excludeGitIgnore is on', async () => {
    await createFile('generated/\n', ['.gitignore']);
    const hidden = await createFile('# Hidden', ['generated', 'hidden.md']);
    const visible = await createFile('# Visible\n\n[[hidden]]\n', [
      'visible.md',
    ]);
    const hiddenAttachment = await createFile('', ['generated', 'hidden.pdf']);
    const visibleAttachment = await createFile('', ['visible.pdf']);
    try {
      await withModifiedConfiguration(
        'foam.files.excludeGitIgnore',
        true,
        async () => {
          const foam = await loadFoam();
          try {
            expect(foam.workspace.find(hidden.uri)).toBeNull();
            expect(foam.workspace.find(visible.uri)).not.toBeNull();
            expect(foam.workspace.find(hiddenAttachment.uri)).toBeNull();
            expect(foam.workspace.find(visibleAttachment.uri)).not.toBeNull();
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

  it('leaves them out when files.exclude hides the .gitignore', async () => {
    await createFile('generated/\n', ['.gitignore']);
    const hidden = await createFile('# Hidden', ['generated', 'hidden.md']);
    const visible = await createFile('# Visible', ['visible.md']);
    try {
      await withModifiedConfiguration(
        'files.exclude',
        { '**/.gitignore': true },
        () =>
          withModifiedConfiguration(
            'foam.files.excludeGitIgnore',
            true,
            async () => {
              const foam = await loadFoam();
              expect(foam.workspace.find(visible.uri)).not.toBeNull();
              expect(foam.workspace.find(hidden.uri)).toBeNull();
              foam.dispose();
            }
          )
      );
    } finally {
      await cleanWorkspace();
    }
  });

  it('skips a .gitignore that cannot be read', async () => {
    await createFile('generated/\n', ['.gitignore']);
    const hidden = await createFile('# Hidden', ['generated', 'hidden.md']);
    const visible = await createFile('# Visible', ['notes', 'visible.md']);
    const locked = await createFile('*\n', ['notes', '.gitignore']);
    chmodSync(locked.uri.toFsPath(), 0o000);
    try {
      await withModifiedConfiguration(
        'foam.files.excludeGitIgnore',
        true,
        async () => {
          const foam = await loadFoam();
          expect(foam.workspace.find(visible.uri)).not.toBeNull();
          expect(foam.workspace.find(hidden.uri)).toBeNull();
          foam.dispose();
        }
      );
    } finally {
      await cleanWorkspace();
    }
  });

  it('keeps them when foam.files.excludeGitIgnore is off', async () => {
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

type GitignoreEvent = 'onDidCreate' | 'onDidChange' | 'onDidDelete';

/**
 * Resolves once file watchers have been told of `event` on `uri`. The
 * extension host hands each batch of events to all its watchers in one
 * synchronous call, so by then the activated extension's watcher has handled
 * it and everything before it.
 */
function watchersSee(event: GitignoreEvent, uri: vscode.Uri): Promise<void> {
  const watcher = vscode.workspace.createFileSystemWatcher('**/.gitignore');
  return new Promise(resolve =>
    watcher[event](seen => {
      if (seen.toString() === uri.toString()) {
        watcher.dispose();
        resolve();
      }
    })
  );
}

/**
 * Waits for each event to reach the watchers before the next step: VS Code
 * merges events on one file that arrive together, and drops a create and a
 * delete altogether.
 */
async function createEditAndDelete(path: string[]): Promise<void> {
  const uri = vscode.Uri.joinPath(
    vscode.workspace.workspaceFolders![0].uri,
    ...path
  );
  const created = watchersSee('onDidCreate', uri);
  await createFile('*\n', path);
  await created;
  const changed = watchersSee('onDidChange', uri);
  await vscode.workspace.fs.writeFile(uri, new TextEncoder().encode('a\n'));
  await changed;
  const deleted = watchersSee('onDidDelete', uri);
  await vscode.workspace.fs.delete(uri);
  await deleted;
}

describe('reloading after a gitignore change', () => {
  it('asks to reload the window when a .gitignore is created, changed or deleted', async () => {
    await getFoamFromVSCode();
    const gitignore = vscode.Uri.joinPath(
      vscode.workspace.workspaceFolders![0].uri,
      '.gitignore'
    );
    try {
      await createEditAndDelete(['earlier', '.gitignore']);
      await withModifiedConfiguration(
        'foam.files.excludeGitIgnore',
        true,
        async () => {
          const info = vi.spyOn(vscode.window, 'showInformationMessage');
          try {
            let seen = watchersSee('onDidCreate', gitignore);
            await createFile('a.md\n', ['.gitignore']);
            await seen;
            expect(info).toHaveBeenCalledWith(askedToReloadForGitignore);

            info.mockClear();
            seen = watchersSee('onDidChange', gitignore);
            await vscode.workspace.fs.writeFile(
              gitignore,
              new TextEncoder().encode('b.md\n')
            );
            await seen;
            expect(info).toHaveBeenCalledWith(askedToReloadForGitignore);

            info.mockClear();
            seen = watchersSee('onDidDelete', gitignore);
            await vscode.workspace.fs.delete(gitignore);
            await seen;
            expect(info).toHaveBeenCalledWith(askedToReloadForGitignore);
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
      await createEditAndDelete(['earlier', '.gitignore']);
      await withModifiedConfiguration(
        'foam.files.excludeGitIgnore',
        true,
        async () => {
          const info = vi.spyOn(vscode.window, 'showInformationMessage');
          try {
            await createEditAndDelete(['node_modules', 'pkg', '.gitignore']);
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

  it('asks to reload the window for a .gitignore that files.exclude hides', async () => {
    await getFoamFromVSCode();
    try {
      await withModifiedConfiguration(
        'files.exclude',
        { '**/.gitignore': true },
        () =>
          withModifiedConfiguration(
            'foam.files.excludeGitIgnore',
            true,
            async () => {
              const info = vi.spyOn(vscode.window, 'showInformationMessage');
              try {
                await createEditAndDelete(['.gitignore']);
                expect(info).toHaveBeenCalledWith(askedToReloadForGitignore);
              } finally {
                info.mockRestore();
              }
            }
          )
      );
    } finally {
      await cleanWorkspace();
    }
  });

  it('asks to reload the window when a folder holding a .gitignore is moved', async () => {
    await getFoamFromVSCode();
    const root = vscode.workspace.workspaceFolders![0].uri;
    const created = watchersSee(
      'onDidCreate',
      vscode.Uri.joinPath(root, 'notes', '.gitignore')
    );
    await createFile('drafts/\n', ['notes', '.gitignore']);
    await created;
    try {
      await withModifiedConfiguration(
        'foam.files.excludeGitIgnore',
        true,
        async () => {
          const info = vi.spyOn(vscode.window, 'showInformationMessage');
          try {
            await vscode.workspace.fs.rename(
              vscode.Uri.joinPath(root, 'notes'),
              vscode.Uri.joinPath(root, 'journal')
            );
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

  it('asks to reload the window when foam.files.excludeGitIgnore is turned on or off', async () => {
    await getFoamFromVSCode();
    const info = vi.spyOn(vscode.window, 'showInformationMessage');
    try {
      await withModifiedConfiguration(
        'foam.files.excludeGitIgnore',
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

  it('says nothing about a .gitignore change while foam.files.excludeGitIgnore is off', async () => {
    await getFoamFromVSCode();
    const info = vi.spyOn(vscode.window, 'showInformationMessage');
    try {
      await createEditAndDelete(['.gitignore']);
      expect(info).not.toHaveBeenCalledWith(askedToReloadForGitignore);
    } finally {
      info.mockRestore();
      await cleanWorkspace();
    }
  });
});

/*
 * This file depends on VS Code as it's used for integration/e2e tests
 */
import * as vscode from 'vscode';
import * as fs from 'fs';
import * as os from 'os';
import path from 'path';
import { TextDecoder, TextEncoder } from 'util';
import { fromVsCodeUri, toVsCodeUri } from '../vscode/utils/vsc-utils';
import { Logger } from '@foam/core';
import { URI } from '@foam/core';
import { Resource } from '@foam/core';
import { randomString, wait } from './test-utils';
import { Foam } from '@foam/core';
import { FoamWorkspace } from '@foam/core';
import { MarkdownResourceProvider, createMarkdownParser } from '@foam/core';
import { FileDataStore } from './test-datastore';

Logger.setLevel('error');

/**
 * Creates a minimal Foam mock with a workspace rooted at all VS Code workspace folders.
 * Shared by spec files that need a Foam instance without a full bootstrap.
 */
export function makeFoamMock() {
  const roots = vscode.workspace.workspaceFolders!.map(f =>
    fromVsCodeUri(f.uri)
  );
  return { workspace: new FoamWorkspace(roots) } as any;
}

/**
 * Deletes everything in the workspace, except for .vscode and .keep, and
 * resolves once the Foam workspace lists none of it.
 * Optionally waits for the Foam workspace to be empty after the cleanup.
 *
 * @param timeout if > 0, wait for the Foam workspace to be empty after cleanup, with this timeout
 * @returns a promise that resolves when the cleanup (and optional wait) is complete
 */
export const cleanWorkspace = async (timeout = 0) => {
  const root = vscode.workspace.workspaceFolders![0].uri;
  // Deleted from the top: on Linux VS Code may not watch a folder created with
  // its parent, so only the workspace folder is sure to report a delete
  // https://github.com/parcel-bundler/watcher/issues/97
  const entries = await vscode.workspace.fs.readDirectory(root);
  await Promise.all(
    entries
      .filter(([name]) => name !== '.vscode' && name !== '.keep')
      .map(([name]) => deleteFile(getUriInWorkspace(name)))
  );
  if (timeout > 0) {
    await waitForEmptyFoamWorkspace(timeout);
  }
};

export const showInEditor = async (uri: URI) => {
  const doc = await vscode.workspace.openTextDocument(toVsCodeUri(uri));
  const editor = await vscode.window.showTextDocument(doc);
  return { doc, editor };
};

export const closeEditors = async () => {
  await vscode.commands.executeCommand('workbench.action.closeAllEditors');
  await wait(100);
};

/**
 * Deletes a file or folder, and resolves once the Foam workspace no longer
 * lists anything at its path.
 */
export const deleteFile = async (file: URI | { uri: URI }) => {
  const uri = 'uri' in file ? file.uri : file;
  // Deleted through a WorkspaceEdit rather than `fs.delete` so that VS Code
  // fires its file-operation events, the way the explorer does.
  const edit = new vscode.WorkspaceEdit();
  edit.deleteFile(toVsCodeUri(uri), {
    recursive: true,
    ignoreIfNotExists: true,
  });
  // A refused edit resolves `false` rather than throwing, so a delete that did
  // not happen is otherwise only noticed by whatever trips over the leftover.
  const applied = await vscode.workspace.applyEdit(edit);
  if (!applied) {
    Logger.error(`deleteFile: VS Code refused to delete ${uri.path}`);
    return;
  }
  await waitForNoteRemovedFromFoamWorkspace(uri);
};

/**
 * Generates a URI within the workspace, either randomly
 * or by using the provided path components
 *
 * @param filepath optional path components for the URI
 * @returns a URI within the workspace
 */
export const getUriInWorkspace = (...filepath: string[]) => {
  const rootUri = fromVsCodeUri(vscode.workspace.workspaceFolders![0].uri);
  filepath = filepath.length > 0 ? filepath : [randomString() + '.md'];
  const uri = rootUri.joinPath(...filepath);
  return uri;
};

export const getFoamFromVSCode = async (): Promise<Foam> => {
  // In test environment, try different extension IDs
  const extension = vscode.extensions.getExtension('foam.foam-vscode')!;

  const exports = extension.isActive
    ? extension.exports
    : await extension.activate();
  if (!exports || !exports.foam) {
    throw new Error('Foam not available in extension exports');
  }

  return exports.foam;
};

export const waitForNoteInFoamWorkspace = async (uri: URI, timeout = 5000) => {
  const start = Date.now();
  const foam = await getFoamFromVSCode();
  const workspace = foam.workspace;

  while (Date.now() - start < timeout) {
    if (workspace.find(uri.path)) {
      return true;
    }
    await wait(100);
  }
  throw new Error(
    `Timeout waiting for note ${uri.toString()} in Foam workspace`
  );
};

/**
 * Waits until the Foam workspace lists no resource at `uri`, nor under it if
 * it is a folder.
 */
export const waitForNoteRemovedFromFoamWorkspace = async (
  uri: URI,
  timeout = 5000
) => {
  const start = Date.now();
  const foam = await getFoamFromVSCode();
  const folderPrefix = uri.path + '/';
  const isListed = () =>
    foam.workspace
      .list()
      .some(
        r => r.uri.path === uri.path || r.uri.path.startsWith(folderPrefix)
      );

  while (Date.now() - start < timeout) {
    if (!isListed()) {
      return true;
    }
    await wait(10);
  }
  throw new Error(
    `Timeout waiting for note ${uri.toString()} to be removed from Foam workspace`
  );
};

export const waitForEmptyFoamWorkspace = async (timeout = 5000) => {
  const start = Date.now();
  const foam = await getFoamFromVSCode();
  const workspace = foam.workspace;

  while (Date.now() - start < timeout) {
    if (workspace.list().length === 0) {
      return true;
    }
    await wait(100);
  }
  const remaining = workspace.list().map(r => r.uri.path);
  throw new Error(
    `Timeout waiting for Foam workspace to be empty (${
      remaining.length
    } resources remaining): ${remaining.join(', ')}`
  );
};

/**
 * Creates a file with a some content.
 *
 * @param content the file content
 * @param path relative file path
 * @returns an object containing various information about the file created
 */
export const createFile = async (content: string, filepath: string[] = []) => {
  const uri = getUriInWorkspace(...filepath);
  const filenameComponents = path.parse(uri.toFsPath());
  await vscode.workspace.fs.writeFile(
    toVsCodeUri(uri),
    new TextEncoder().encode(content)
  );
  return { uri, content, ...filenameComponents };
};

export const renameFile = (from: URI, to: URI) => {
  const edit = new vscode.WorkspaceEdit();
  edit.renameFile(toVsCodeUri(from), toVsCodeUri(to));
  return vscode.workspace.applyEdit(edit);
};

const decoder = new TextDecoder('utf-8');
export const readFile = async (uri: URI) => {
  const content = await vscode.workspace.fs.readFile(toVsCodeUri(uri));
  return decoder.decode(content);
};

/**
 * A workspace that reads its notes from the files of the VS Code test
 * workspace, as Foam's own workspace does. Starts with no notes.
 */
export const createFileWorkspace = (roots: URI[] = []) => {
  const workspace = new FoamWorkspace(roots);
  workspace.registerProvider(
    new MarkdownResourceProvider(
      new FileDataStore(
        readFile,
        vscode.workspace.workspaceFolders![0].uri.fsPath
      ),
      createMarkdownParser()
    )
  );
  return workspace;
};

export const createNote = (r: Resource) => {
  const content = `# ${r.title}

  some content and ${r.links
    .map(l => l.rawText)
    .join(' some content between links.\n')}
  last line.
`;
  return vscode.workspace.fs.writeFile(
    toVsCodeUri(r.uri),
    new TextEncoder().encode(content)
  );
};

export const runCommand = async <T>(command: string, args?: T) =>
  vscode.commands.executeCommand(command, args);

/**
 * Runs a function with a modified configuration and
 * restores the original configuration afterwards
 *
 * @param key the key of the configuration to modify
 * @param value the value to set the configuration to
 * @param fn the function to execute
 */
export const withModifiedConfiguration = async (
  key: string,
  value: unknown,
  fn: () => void | Promise<void>
) => {
  const old = vscode.workspace.getConfiguration().inspect(key);
  await vscode.workspace.getConfiguration().update(key, value);
  try {
    await fn();
  } finally {
    await vscode.workspace.getConfiguration().update(key, old?.workspaceValue);
  }
};

/**
 * Runs a function with a modified Foam configuration and
 * restores the original configuration afterwards
 *
 * @param key the key of the Foam configuration to modify
 * @param value the value to set the configuration to
 * @param fn the function to execute
 */
export const withModifiedFoamConfiguration = (
  key: string,
  value: unknown,
  fn: () => void | Promise<void>
) => withModifiedConfiguration(`foam.${key}`, value, fn);

/**
 * Whether VS Code's suggest list would keep `item` once `typed` follows the
 * trigger. It approximates VS Code's filter, which ignores case but not
 * accents, and by default only matches from the start of a word of the
 * filter text. VS Code, not Foam, does that filtering.
 */
export const foundByTyping = (item: vscode.CompletionItem, typed: string) => {
  const text = ` ${item.filterText ?? String(item.label)}`.toLowerCase();
  return text.includes(` ${typed}`) || text.includes(`/${typed}`);
};

/** The view type of VS Code's built-in Markdown Editor. */
export const MARKDOWN_EDITOR_VIEW_TYPE = 'vscode.markdown.editor';

/**
 * Runs `fn` with the files matching `pattern` (by default, `*.md`) associated
 * with the built-in Markdown Editor, and restores the original associations
 * afterwards.
 */
export const withMarkdownEditorAssociation = (
  fn: () => void | Promise<void>,
  pattern = '*.md'
) =>
  withModifiedConfiguration(
    'workbench.editorAssociations',
    { [pattern]: MARKDOWN_EDITOR_VIEW_TYPE },
    fn
  );

/**
 * The view type of the editor showing the active tab, or `undefined` when it
 * is a text editor.
 */
export const getActiveTabViewType = (): string | undefined =>
  (
    vscode.window.tabGroups.activeTabGroup.activeTab?.input as {
      viewType?: string;
    }
  )?.viewType;

/**
 * Runs `fn` as if a fresh temporary directory were a second workspace root,
 * after the real one: both the unit mock and the e2e host open one folder.
 */
export async function withSecondRoot(fn: (root: URI) => Promise<void>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'foam-second-root-'));
  const root = URI.file(dir);
  const [first] = vscode.workspace.workspaceFolders!;
  const folders = vi
    .spyOn(vscode.workspace, 'workspaceFolders', 'get')
    .mockReturnValue([
      first,
      { uri: toVsCodeUri(root), name: 'notes', index: 1 },
    ]);
  try {
    await fn(root);
  } finally {
    folders.mockRestore();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * Runs `fn` and returns the folders that `workspace.findFiles` was asked to
 * search for `pattern`, as file system paths.
 *
 * Only the calls using that glob are reported: the spy is on the `workspace`
 * object the running extension shares, and the extension lists folders with
 * `findFiles` of its own whenever one appears (`listFilesInFolder` in
 * extension.ts), so its calls land in the same recording.
 */
export async function foldersSearchedFor(
  pattern: string,
  fn: () => Promise<unknown>
): Promise<string[]> {
  const findFiles = vi.spyOn(vscode.workspace, 'findFiles');
  try {
    await fn();
    return findFiles.mock.calls
      .map(([include]) => include)
      .filter(
        (include): include is vscode.RelativePattern =>
          include instanceof vscode.RelativePattern &&
          include.pattern === pattern
      )
      .map(include => include.baseUri.fsPath);
  } finally {
    findFiles.mockRestore();
  }
}

/**
 * Utility function to check if two URIs are the same.
 * It has the goal of supporting Uri and URI, and dealing with
 * inconsistencies in the way they are represented (especially the
 * drive letter in Windows)
 *
 * @param actual the actual value
 * @param expected the expected value
 */
export const expectSameUri = (
  actual: vscode.Uri | URI,
  expected: vscode.Uri | URI
) => {
  expect(actual.path.toLocaleLowerCase()).toEqual(
    expected.path.toLocaleLowerCase()
  );
};

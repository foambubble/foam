import {
  Disposable,
  EndOfLine,
  FileType,
  RelativePattern,
  Selection,
  SnippetString,
  TextDocument,
  Uri,
  ViewColumn,
  window,
  workspace,
  WorkspaceEdit,
  WorkspaceFolder,
  MarkdownString,
} from 'vscode';
import { getExcerpt, stripFrontMatter, stripImages } from '@foam/core';
import { isSome } from '@foam/core';
import { fromVsCodeUri, toVsCodeUri } from '../utils/vsc-utils';
import { asAbsoluteUri, Config, FoamWorkspace, URI } from '@foam/core';
import { getFoamVsCodeConfig } from '../config';
import {
  GenericDataStore,
  GitignoreFile,
  GlobMatcher,
  IDataStore,
  IMatcher,
} from '@foam/core';

interface SelectionInfo {
  document: TextDocument;
  selection: Selection;
  content: string;
}

/**
 * The only commands a `command:` link in a Foam hover tooltip may run; every
 * other `command:` link there is blocked.
 */
export const FOAM_TOOLTIP_TRUSTED_COMMANDS = [
  'foam-vscode.open-resource',
  'foam-vscode.create-note',
];

export function getNoteTooltip(content: string): MarkdownString {
  const strippedContent = stripFrontMatter(stripImages(content));
  return formatMarkdownTooltip(strippedContent);
}

export function formatMarkdownTooltip(content: string): MarkdownString {
  const LINES_LIMIT = 16;
  const { excerpt, lines } = getExcerpt(content, LINES_LIMIT);
  const totalLines = content.split('\n').length;
  const diffLines = totalLines - lines;
  const ellipsis = diffLines > 0 ? `\n\n[...] *(+ ${diffLines} lines)*` : '';
  const md = new MarkdownString(`${excerpt}${ellipsis}`);
  md.isTrusted = { enabledCommands: FOAM_TOOLTIP_TRUSTED_COMMANDS };
  return md;
}

export const getFoamDocSelectors = () =>
  getFoamVsCodeConfig<string[]>('supportedLanguages', ['markdown']).flatMap(
    lang => [
      { language: lang, scheme: 'file' },
      { language: lang, scheme: 'vscode-vfs' },
      { language: lang, scheme: 'untitled' },
    ]
  );

/**
 * The URI of the file shown in `tab`, falling back to `editor.activeUri`.
 * A tab input carrying a URI (text, custom and notebook editors) wins.
 * Webview tabs carry no URI, only a label that conventionally holds the file's
 * basename, maybe prefixed ("Preview note-a.md"): with `fWorkspace`, the label
 * and its space-delimited suffixes that end in an extension are resolved like
 * a wikilink identifier, longest first. `undefined` when no file matches.
 */
export function pickTabUri(
  tab: { input?: unknown; label?: string } | undefined,
  editor: { activeUri?: Uri; visibleUris?: Uri[] } | undefined,
  fWorkspace?: FoamWorkspace
): URI | undefined {
  const input = tab?.input;
  if (
    input &&
    typeof input === 'object' &&
    'uri' in input &&
    input.uri != null
  ) {
    return fromVsCodeUri(input.uri as Uri);
  }
  if (fWorkspace && tab?.label) {
    for (const candidate of labelToFileNameCandidates(tab.label)) {
      const resource = fWorkspace.find(candidate);
      if (resource) {
        return resource.uri;
      }
    }
  }
  if (isBuiltinMarkdownPreview(input) && editor?.visibleUris?.length) {
    const sole = soleMarkdownUri(editor.visibleUris);
    if (sole) {
      return fromVsCodeUri(sole);
    }
  }
  return editor?.activeUri ? fromVsCodeUri(editor.activeUri) : undefined;
}

function isBuiltinMarkdownPreview(input: unknown): boolean {
  return (
    !!input &&
    typeof input === 'object' &&
    'viewType' in input &&
    typeof input.viewType === 'string' &&
    input.viewType.endsWith('markdown.preview')
  );
}

function soleMarkdownUri(uris: Uri[]): Uri | undefined {
  const markdown = uris.filter(u => u.path.endsWith('.md'));
  return markdown.length === 1 ? markdown[0] : undefined;
}

function labelToFileNameCandidates(label: string): string[] {
  const words = label.split(' ');
  const candidates = [label];
  for (let i = 1; i < words.length; i++) {
    const candidate = words.slice(i).join(' ');
    if (/\.\w+$/.test(candidate)) {
      candidates.push(candidate);
    }
  }
  return candidates;
}

/**
 * The URI of the file in the active tab: a text editor, custom editor,
 * notebook, or a webview whose label names a note in `fWorkspace`.
 * `undefined` when the active tab maps to no file.
 */
export function getActiveTabUri(fWorkspace?: FoamWorkspace): URI | undefined {
  return pickTabUri(
    window.tabGroups?.activeTabGroup?.activeTab,
    {
      activeUri: window.activeTextEditor?.document.uri,
      visibleUris: window.visibleTextEditors?.map(e => e.document.uri),
    },
    fWorkspace
  );
}

/**
 * Calls `listener` whenever the active tab may have changed: the active text
 * editor, a tab within a group, or the focused group (switching split groups
 * doesn't fire `onDidChangeTabs`). It may fire several times for one user
 * action; the listener dedupes.
 */
export function onDidChangeActiveTab(listener: () => void): Disposable {
  const subscriptions = [
    window.onDidChangeActiveTextEditor(() => listener()),
    window.tabGroups.onDidChangeTabs(() => listener()),
    window.tabGroups.onDidChangeTabGroups(() => listener()),
  ];
  return {
    dispose: () => subscriptions.forEach(s => s.dispose()),
  };
}

export function isMdDocument(document: TextDocument): boolean {
  const supportedLanguages = getFoamVsCodeConfig<string[]>(
    'supportedLanguages',
    ['markdown']
  );
  return supportedLanguages.includes(document.languageId);
}

export function getWorkspaceDefaultScheme(): string {
  if (workspace.workspaceFolders === undefined) {
    throw new Error('An open folder or workspace is required');
  }
  return workspace.workspaceFolders[0].uri.scheme;
}

export function findSelectionContent(): SelectionInfo | undefined {
  const editor = window.activeTextEditor;
  if (editor === undefined) {
    return undefined;
  }

  const document = editor.document;
  const selection = editor.selection;

  if (!document || selection.isEmpty) {
    return undefined;
  }

  return {
    document,
    selection,
    content: document.getText(selection),
  };
}

export async function focusNote(
  notePath: URI,
  moveCursorToEnd: boolean,
  viewColumn: ViewColumn = ViewColumn.Active
) {
  const document = await workspace.openTextDocument(toVsCodeUri(notePath));
  const editor = await window.showTextDocument(document, viewColumn);

  if (moveCursorToEnd) {
    const { lineCount } = editor.document;
    const { range } = editor.document.lineAt(lineCount - 1);
    editor.selection = new Selection(range.end, range.end);
  }

  return { document, editor };
}

export async function createDocAndFocus(
  text: SnippetString,
  filepath: URI,
  viewColumn: ViewColumn = ViewColumn.Active
) {
  await workspace.fs.writeFile(
    toVsCodeUri(filepath),
    new TextEncoder().encode('')
  );
  const note = await focusNote(filepath, true, viewColumn);
  await note.editor.insertSnippet(text);
  await note.document.save();
}

/**
 * Opens an editor with `text` inserted as a snippet, without saving. Without
 * `filepath` the editor is untitled and saving asks where. With it, saving
 * writes to `filepath` without a dialog; if a file is already there, its
 * editor opens with the content replaced, so the file changes only on save.
 */
export async function openUnsavedDocAndFocus(
  text: SnippetString,
  filepath: URI | undefined,
  viewColumn: ViewColumn = ViewColumn.Active
) {
  const document = !filepath
    ? await workspace.openTextDocument({ language: 'markdown' })
    : (findUnsavedDocAt(filepath) ??
      (await workspace.openTextDocument(
        // VS Code refuses an untitled document over an existing file.
        (await fileExists(filepath))
          ? toVsCodeUri(filepath)
          : toVsCodeUri(filepath).with({ scheme: 'untitled' })
      )));
  const editor = await window.showTextDocument(document, viewColumn);
  const end = document.lineAt(document.lineCount - 1).range.end;
  editor.selection = new Selection(0, 0, end.line, end.character);
  await editor.insertSnippet(text);
}

/**
 * The open untitled document associated with `uri`, if any. Saving it writes
 * to `uri` without asking.
 */
export function findUnsavedDocAt(uri: URI): TextDocument | undefined {
  const path = toVsCodeUri(uri).path;
  return workspace.textDocuments.find(
    doc => doc.uri.scheme === 'untitled' && doc.uri.path === path
  );
}

export async function replaceSelection(
  document: TextDocument,
  selection: Selection,
  content: string
) {
  const originatingFileEdit = new WorkspaceEdit();
  originatingFileEdit.replace(document.uri, selection, content);
  await workspace.applyEdit(originatingFileEdit);
}

export function getDocumentEOL(document: TextDocument): string {
  return document.eol === EndOfLine.CRLF ? '\r\n' : '\n';
}

/** @throws Error when no text editor is active. */
export function getCurrentEditorDirectory(): URI {
  const uri = window.activeTextEditor?.document?.uri;

  if (isSome(uri)) {
    return fromVsCodeUri(uri).getDirectory();
  }

  throw new Error('No editor open');
}

export async function fileExists(uri: URI): Promise<boolean> {
  try {
    const stat = await workspace.fs.stat(toVsCodeUri(uri));
    return stat.type === FileType.File;
  } catch {
    return false;
  }
}

export async function dirExists(uri: URI): Promise<boolean> {
  try {
    const stat = await workspace.fs.stat(toVsCodeUri(uri));
    return stat.type === FileType.Directory;
  } catch {
    return false;
  }
}

export async function readFile(uri: URI): Promise<string | undefined> {
  if (await fileExists(uri)) {
    return workspace.fs
      .readFile(toVsCodeUri(uri))
      .then(bytes => new TextDecoder('utf-8').decode(bytes));
  }
  return undefined;
}

export function deleteFile(uri: URI) {
  return workspace.fs.delete(toVsCodeUri(uri), { recursive: true });
}

const utf8Encoder = new TextEncoder();

export async function writeFile(uri: URI, content: string): Promise<void> {
  await workspace.fs.createDirectory(toVsCodeUri(uri.getDirectory()));
  await workspace.fs.writeFile(toVsCodeUri(uri), utf8Encoder.encode(content));
}

export function asAbsoluteWorkspaceUri(uriOrPath: URI | string): URI {
  if (workspace.workspaceFolders === undefined) {
    throw new Error('An open folder or workspace is required');
  }
  const folders = workspace.workspaceFolders.map(folder =>
    fromVsCodeUri(folder.uri)
  );
  return asAbsoluteUri(uriOrPath, folders);
}

/**
 * The globs that apply in each workspace folder, by folder name. A glob that
 * starts with a folder's name applies to that folder alone, relative to it;
 * any other applies to every folder.
 */
export function globsByFolder(
  globs: string[],
  folders: readonly WorkspaceFolder[]
): Map<string, string[]> {
  const byFolder = new Map<string, string[]>(folders.map(f => [f.name, []]));
  for (const glob of globs) {
    const [first, ...rest] = glob.split('/');
    const ownFolderGlobs = byFolder.get(first);
    if (ownFolderGlobs) {
      ownFolderGlobs.push(rest.join('/'));
    } else {
      byFolder.forEach(folderGlobs => folderGlobs.push(glob));
    }
  }
  return byFolder;
}

/**
 * The `.gitignore` files in `folder`, whether or not a setting hides them, less
 * those that can't be read.
 */
async function readGitignoreFiles(
  folder: Uri,
  dataStore: IDataStore
): Promise<GitignoreFile[]> {
  const uris = await workspace.findFiles(
    new RelativePattern(folder, '**/.gitignore'),
    null
  );
  const files = await Promise.all(
    uris.map(fromVsCodeUri).map(async uri => ({
      uri,
      content: await dataStore.read(uri),
    }))
  );
  return files.filter((file): file is GitignoreFile => file.content !== null);
}

export async function createMatcherAndDataStore(
  includes: string[],
  excludes: string[],
  excludeGitIgnore = false
): Promise<{
  matcher: IMatcher;
  dataStore: IDataStore;
  includePatterns: Map<string, string[]>;
  excludePatterns: Map<string, string[]>;
}> {
  const folders = workspace.workspaceFolders;
  if (folders === undefined) {
    throw new Error('An open folder or workspace is required');
  }
  const includePatterns = globsByFolder(includes, folders);
  const excludePatterns = globsByFolder(excludes, folders);

  const listFiles = async () => {
    // Not `push(...uris)`: V8 overflows the call stack spreading ~125k arguments.
    const allFiles: Uri[] = [];

    for (const folder of folders) {
      const folderIncludes = includePatterns.get(folder.name)!;
      const folderExcludes = excludePatterns.get(folder.name)!;
      const excludePattern =
        folderExcludes.length > 0
          ? new RelativePattern(folder.uri, `{${folderExcludes.join(',')}}`)
          : null;

      if (folderIncludes.length === 0) {
        continue;
      }

      if (folderIncludes.length === 1) {
        const uris = await workspace.findFiles(
          new RelativePattern(folder.uri, folderIncludes[0]),
          excludePattern
        );
        for (const uri of uris) {
          allFiles.push(uri);
        }
        continue;
      }

      const seen = new Map<string, Uri>();

      for (const includePattern of folderIncludes) {
        const uris = await workspace.findFiles(
          new RelativePattern(folder.uri, includePattern),
          excludePattern
        );
        for (const uri of uris) {
          const key = uri.toString();
          if (!seen.has(key)) {
            seen.set(key, uri);
          }
        }
      }

      for (const uri of seen.values()) {
        allFiles.push(uri);
      }
    }

    return allFiles.map(fromVsCodeUri);
  };

  const decoder = new TextDecoder('utf-8');
  const readFile = async (uri: URI) => {
    const content = await workspace.fs.readFile(toVsCodeUri(uri));
    return decoder.decode(content);
  };
  const deleteFile = async (uri: URI) => {
    await workspace.fs.delete(toVsCodeUri(uri));
  };
  const moveFile = async (from: URI, to: URI) => {
    await workspace.fs.createDirectory(toVsCodeUri(to.getDirectory()));
    await workspace.fs.rename(toVsCodeUri(from), toVsCodeUri(to), {
      overwrite: false,
    });
  };
  const fileExists = async (uri: URI) => {
    try {
      await workspace.fs.stat(toVsCodeUri(uri));
      return true;
    } catch {
      return false;
    }
  };

  const dataStore = new GenericDataStore(
    listFiles,
    readFile,
    writeFile,
    deleteFile,
    moveFile,
    fileExists
  );
  const matcher = new GlobMatcher(
    await Promise.all(
      folders.map(async folder => ({
        uri: fromVsCodeUri(folder.uri),
        include: includePatterns.get(folder.name)!,
        exclude: excludePatterns.get(folder.name)!,
        gitignore: excludeGitIgnore
          ? await readGitignoreFiles(folder.uri, dataStore)
          : [],
      }))
    )
  );

  return { matcher, dataStore, includePatterns, excludePatterns };
}

/**
 * The matcher and data store for the files Foam loads: what
 * `foam.files.include` and `foam.files.exclude` select, less what `.gitignore`
 * files ignore while `foam.files.excludeGitIgnore` is on.
 */
export function createMatcherAndDataStoreFromSettings() {
  return createMatcherAndDataStore(
    Config.getFilesInclude(),
    Config.getFilesExclude(),
    Config.getExcludeGitIgnore()
  );
}

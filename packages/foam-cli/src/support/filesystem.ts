import fs from 'node:fs/promises';
import path from 'node:path';
import micromatch from 'micromatch';

import {
  URI,
  FoamError,
  AttachmentResourceProvider,
  IDataStore,
  IMatcher,
  IWatcher,
  createMarkdownParser,
  MarkdownResourceProvider,
  bootstrap,
  Config,
  DefaultFoamConfig,
  cascadeFoamConfig,
  GitignoreFile,
  Logger,
} from '@foam/core';
import { readFoamConfig } from './config';
import { GlobMatcher } from './glob-matcher';

const DEFAULT_EXCLUDED_DIR_NAMES = new Set([
  '.astro',
  '.git',
  'node_modules',
  '.yarn',
]);

const isWithinPath = (candidate: string, parent: string) => {
  const relative = path.relative(parent, candidate);
  return (
    relative === '' ||
    (!relative.startsWith('..') && !path.isAbsolute(relative))
  );
};

export class NodeFileDataStore implements IDataStore {
  constructor(
    private readonly rootDir: string,
    private readonly excludedPaths: string[],
    private readonly matcher: IMatcher
  ) {}

  async list(pattern?: string) {
    const files: string[] = [];
    await collectFiles(this.rootDir, files, this.excludedPaths);
    let uris = files.map(file => URI.file(file));
    if (pattern) {
      const absoluteGlob = path.posix.join(this.rootDir, pattern);
      const matched = micromatch(
        uris.map(u => u.toFsPath()),
        [absoluteGlob]
      );
      const matchedSet = new Set(matched);
      uris = uris.filter(u => matchedSet.has(u.toFsPath()));
    }
    return uris.filter(uri => this.matcher.isMatch(uri));
  }

  async read(uri: URI) {
    try {
      return await fs.readFile(uri.toFsPath(), 'utf8');
    } catch {
      return null;
    }
  }

  async write(uri: URI, content: string): Promise<void> {
    const fsPath = await this.resolveInsideWorkspace(uri);
    await fs.mkdir(path.dirname(fsPath), { recursive: true });
    await fs.writeFile(fsPath, content, 'utf8');
  }

  async delete(uri: URI): Promise<void> {
    const fsPath = await this.resolveInsideWorkspace(uri, { linkItself: true });
    try {
      await fs.unlink(fsPath);
    } catch (err: any) {
      if (err.code !== 'ENOENT') throw err;
    }
  }

  async move(from: URI, to: URI): Promise<void> {
    const fromFs = await this.resolveInsideWorkspace(from, {
      linkItself: true,
    });
    const toFs = await this.resolveInsideWorkspace(to);
    await fs.mkdir(path.dirname(toFs), { recursive: true });
    await fs.rename(fromFs, toFs);
  }

  async exists(uri: URI): Promise<boolean> {
    try {
      await fs.access(uri.toFsPath());
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Returns `uri`'s path with `..` segments resolved, and throws unless it
   * lies inside the workspace once symlinks are resolved as well. A dangling
   * symlink on the way counts as outside, since writing through it would
   * create its target wherever it points. With `linkItself`, a symlink at
   * the path itself is checked where it is, not where it points: deleting or
   * renaming it changes the link only.
   *
   * Callers must use the returned path: the OS would resolve a `..` after a
   * symlink from the symlink's target.
   */
  private async resolveInsideWorkspace(
    uri: URI,
    { linkItself = false } = {}
  ): Promise<string> {
    const fsPath = path.resolve(uri.toFsPath());
    let existing = linkItself ? path.dirname(fsPath) : fsPath;
    const missing = linkItself ? [path.basename(fsPath)] : [];
    while (!(await isPresent(existing))) {
      missing.unshift(path.basename(existing));
      existing = path.dirname(existing);
    }
    const realPath = await fs.realpath(existing).then(
      real => path.join(real, ...missing),
      () => undefined
    );
    const realRoot = await fs.realpath(this.rootDir);
    if (realPath === undefined || !isWithinPath(realPath, realRoot)) {
      throw new FoamError(
        'invalid_input',
        `Cannot write outside the workspace: ${fsPath}`,
        { uri: fsPath }
      );
    }
    return fsPath;
  }
}

const isPresent = (fsPath: string) =>
  fs.lstat(fsPath).then(
    () => true,
    () => false
  );

async function readGitignoreFiles(
  rootDir: string,
  excludedPaths: string[]
): Promise<GitignoreFile[]> {
  const paths: string[] = [];
  await collectFiles(rootDir, paths, excludedPaths);
  const files: GitignoreFile[] = [];
  for (const file of paths) {
    if (path.basename(file) !== '.gitignore') {
      continue;
    }
    try {
      files.push({
        uri: URI.file(file),
        content: await fs.readFile(file, 'utf8'),
      });
    } catch (err) {
      Logger.warn(`Skipping a .gitignore that can't be read: ${err}`);
    }
  }
  return files;
}

async function collectFiles(
  dir: string,
  files: string[],
  excludedPaths: string[]
) {
  const entries = await fs.readdir(dir, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);

    if (
      excludedPaths.some(excludedPath => isWithinPath(fullPath, excludedPath))
    ) {
      continue;
    }

    if (entry.isDirectory()) {
      if (DEFAULT_EXCLUDED_DIR_NAMES.has(entry.name)) {
        continue;
      }

      await collectFiles(fullPath, files, excludedPaths);
      continue;
    }

    files.push(fullPath);
  }
}

export interface LoadWorkspaceOptions {
  excludedPaths?: string[];
  noteExtensions?: string[];
}

export async function loadWorkspaceFromDirectory(
  workspaceDir: string,
  options: LoadWorkspaceOptions & {
    /**
     * Keeps the in-memory graph in sync with on-disk changes. When omitted,
     * the workspace is a snapshot.
     */
    watcher?: IWatcher;
  } = {}
) {
  const rootDir = path.resolve(workspaceDir);
  const rootUri = URI.file(rootDir);

  const workspaceSource = readFoamConfig(rootDir);
  const foamConfig = cascadeFoamConfig(
    [workspaceSource],
    new DefaultFoamConfig()
  );
  Config.setDefaultConfig(foamConfig);

  const excludedPaths = [
    ...new Set(
      (options.excludedPaths ?? []).map(excludedPath =>
        path.resolve(excludedPath)
      )
    ),
  ];

  const matcher = new GlobMatcher(
    Config.getFilesInclude(),
    Config.getFilesExclude(),
    rootUri,
    Config.getExcludeGitIgnore()
      ? await readGitignoreFiles(rootDir, excludedPaths)
      : []
  );

  const dataStore = new NodeFileDataStore(rootDir, excludedPaths, matcher);

  const noteExtensions = options.noteExtensions ?? Config.getNotesExtensions();
  const parser = createMarkdownParser();
  const providers = [
    new MarkdownResourceProvider(dataStore, parser, noteExtensions),
    new AttachmentResourceProvider(Config.getAttachmentExtensions()),
  ];

  const foam = await bootstrap({
    roots: [rootUri],
    matcher,
    watcher: options.watcher,
    dataStore,
    parser,
    providers,
    defaultExtension: Config.getDefaultNoteExtension(),
    timingLogLevel: options.watcher ? 'info' : 'debug',
  });

  return {
    rootDir,
    rootUri,
    workspace: foam.workspace,
    foam,
    dataStore,
  };
}

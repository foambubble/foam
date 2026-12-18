import { URI } from '../model/uri';
import { Logger } from '../utils/log';
import { Event } from '../common/event';

export interface IDataStore {
  /**
   * With no argument, returns the full set of URIs the store can see.
   *
   * When a workspace-relative glob `pattern` is passed, the store **must**
   * return only URIs matching that glob.
   */
  list: (pattern?: string) => Promise<URI[]>;

  /**
   * Returns `null` in case of errors while reading
   */
  read: (uri: URI) => Promise<string | null>;

  /**
   * Creates parent directories as needed. Overwrites existing files.
   */
  write: (uri: URI, content: string) => Promise<void>;

  /**
   * No-op if the file doesn't exist.
   */
  delete: (uri: URI) => Promise<void>;

  /**
   * Creates destination parent directories as needed. Atomic where the
   * underlying filesystem supports it.
   */
  move: (from: URI, to: URI) => Promise<void>;

  exists: (uri: URI) => Promise<boolean>;
}

export interface IWatcher {
  onDidChange: Event<URI>;
  /** Fires for each created file, including those inside a created folder */
  onDidCreate: Event<URI>;
  /** Fires for a deleted file, or for a deleted folder without its files */
  onDidDelete: Event<URI>;
}

export interface IMatcher {
  match(files: URI[]): URI[];

  isMatch(uri: URI): boolean;

  /**
   * To be called when new files are added to the workspace.
   */
  refresh(): Promise<void>;

  include: string[];

  exclude: string[];
}

export class GenericDataStore implements IDataStore {
  constructor(
    private readonly listFiles: (pattern?: string) => Promise<URI[]>,
    private readFile: (uri: URI) => Promise<string>,
    private readonly writeFile?: (uri: URI, content: string) => Promise<void>,
    private readonly deleteFile?: (uri: URI) => Promise<void>,
    private readonly moveFile?: (from: URI, to: URI) => Promise<void>,
    private readonly fileExists?: (uri: URI) => Promise<boolean>
  ) {}

  async list(pattern?: string): Promise<URI[]> {
    return this.listFiles(pattern);
  }

  async read(uri: URI) {
    try {
      return await this.readFile(uri);
    } catch (e) {
      Logger.error(
        `FileDataStore: error while reading uri: ${uri.path} - ${e}`
      );
      return null;
    }
  }

  async write(uri: URI, content: string): Promise<void> {
    if (!this.writeFile) {
      throw new Error('GenericDataStore: write not supported');
    }
    return this.writeFile(uri, content);
  }

  async delete(uri: URI): Promise<void> {
    if (!this.deleteFile) {
      throw new Error('GenericDataStore: delete not supported');
    }
    return this.deleteFile(uri);
  }

  async move(from: URI, to: URI): Promise<void> {
    if (!this.moveFile) {
      throw new Error('GenericDataStore: move not supported');
    }
    return this.moveFile(from, to);
  }

  async exists(uri: URI): Promise<boolean> {
    if (!this.fileExists) {
      throw new Error('GenericDataStore: exists not supported');
    }
    return this.fileExists(uri);
  }
}

export class FileListBasedMatcher implements IMatcher {
  private files: string[] = [];
  include: string[];
  exclude: string[];

  constructor(
    files: URI[],
    private readonly listFiles: () => Promise<URI[]>,
    include: string[] = ['**/*'],
    exclude: string[] = []
  ) {
    this.files = files.map(f => f.path);
    this.include = include;
    this.exclude = exclude;
  }

  match(files: URI[]): URI[] {
    return files.filter(f => this.files.includes(f.path));
  }

  isMatch(uri: URI): boolean {
    return this.files.includes(uri.path);
  }

  async refresh() {
    this.files = (await this.listFiles()).map(f => f.path);
  }

  static async createFromListFn(
    listFiles: () => Promise<URI[]>,
    include: string[] = ['**/*'],
    exclude: string[] = []
  ) {
    const files = await listFiles();
    return new FileListBasedMatcher(files, listFiles, include, exclude);
  }
}

export class AlwaysIncludeMatcher implements IMatcher {
  include: string[] = ['**/*'];
  exclude: string[] = [];
  match(files: URI[]): URI[] {
    return files;
  }

  isMatch(uri: URI): boolean {
    return true;
  }

  async refresh(): Promise<void> {}
}

export class SubstringExcludeMatcher implements IMatcher {
  include: string[] = ['**/*'];
  exclude: string[] = [];
  constructor(exclude: string) {
    this.exclude = [exclude];
  }

  match(files: URI[]): URI[] {
    return files.filter(f => this.isMatch(f));
  }

  isMatch(uri: URI): boolean {
    return !uri.path.includes(this.exclude[0]);
  }

  async refresh(): Promise<void> {}
}

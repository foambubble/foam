import { Resource, ResourceLink } from './note';
import { URI, resolveInRootByName } from './uri';
import {
  isAbsolute,
  getExtension,
  changeExtension,
  fromFsPath,
  isPathWithin,
  relativeTo,
} from '../utils/path';
import { isSome } from '../utils';
import { mapWithConcurrency } from '../utils/core';
import { Emitter } from '../common/event';
import { ResourceProvider } from './provider';
import { IDisposable } from '../common/lifecycle';
import { IDataStore, IMatcher } from '../services/datastore';
import TrieMap from 'mnemonist/trie-map';

export class FoamWorkspace implements IDisposable {
  private onDidAddEmitter = new Emitter<Resource>();
  private onDidUpdateEmitter = new Emitter<{ old: Resource; new: Resource }>();
  private onDidDeleteEmitter = new Emitter<Resource>();
  onDidAdd = this.onDidAddEmitter.event;
  onDidUpdate = this.onDidUpdateEmitter.event;
  onDidDelete = this.onDidDeleteEmitter.event;

  private providers: ResourceProvider[] = [];

  private _resources: TrieMap<string, Resource[]> = new TrieMap();

  private _directoryIndex: Map<string, URI> = new Map();

  /** Basenames (without extension, lowercase) that qualify as directory index files, in priority order */
  public static readonly DIRECTORY_INDEX_NAMES = ['index', 'readme'];

  /**
   * In priority order: the first root is the one used when a path must
   * resolve to exactly one root.
   */
  readonly roots: URI[];

  constructor(
    roots: URI[] = [],
    public defaultExtension: string = '.md'
  ) {
    this.roots = roots;
  }

  registerProvider(provider: ResourceProvider) {
    this.providers.push(provider);
  }

  /**
   * Resolves a path string to an absolute URI within this workspace.
   *
   * Filesystem inputs (Windows drive paths, UNC paths, backslash separators)
   * are normalized to POSIX via {@link fromFsPath}, then classified.
   *
   * Resolution rules (in order):
   * 1. Filesystem-absolute path already under a workspace root → returned as-is
   * 2. Workspace-relative absolute path (starts with '/' but not under any root) →
   *    resolved as roots[0].joinPath(path)
   * 3. Relative path → resolved against the directory of the `relativeTo`
   *    file if provided, otherwise against roots[0]
   *
   * Throws when `roots` is empty and no `relativeTo` is provided.
   */
  resolveUri(filepath: string, relativeTo?: URI): URI {
    const [normalized] = fromFsPath(filepath);

    if (isAbsolute(normalized)) {
      if (this.roots.length === 0) {
        if (relativeTo) {
          return relativeTo.forPath(normalized);
        }
        throw new Error(
          'Cannot resolve absolute path without workspace roots or a relativeTo URI'
        );
      }
      if (this.findContainingRoot(normalized)) {
        return this.roots[0].forPath(normalized);
      }
      return this.roots[0].joinPath(normalized);
    }

    if (relativeTo) {
      return relativeTo.getDirectory().joinPath(normalized);
    }
    if (this.roots.length === 0) {
      throw new Error(
        'Cannot resolve relative path without a relativeTo URI or workspace roots'
      );
    }
    return this.roots[0].joinPath(normalized);
  }

  /**
   * Resolves where a new note goes. Like {@link resolveUri}, except that a
   * workspace-relative absolute path whose first segment is a root's folder
   * name resolves into that root: `/notes/inbox/x.md` lands in the `notes`
   * root rather than in `roots[0]/notes/`. This holds with a single root too.
   */
  resolveNoteUri(filepath: string): URI {
    const [normalized] = fromFsPath(filepath);
    if (isAbsolute(normalized) && !this.findContainingRoot(normalized)) {
      const inNamedRoot = resolveInRootByName(normalized, this.roots);
      if (inNamedRoot) {
        return inNamedRoot;
      }
    }
    return this.resolveUri(filepath);
  }

  private findContainingRoot(path: string): URI | undefined {
    return this.roots.find(root => isPathWithin(path, root.path));
  }

  /**
   * Turns an absolute resource URI into a workspace-relative path with a leading
   * slash (e.g. `/projects/note.md`, or `/` for a note at the root). Falls back
   * to the URI's absolute path when it lies under no workspace root.
   */
  relativePath(uri: URI): string {
    const root = this.findContainingRoot(uri.path);
    if (!root) return uri.path;
    const rel = relativeTo(uri.path, root.path);
    return rel === '' ? '/' : '/' + rel;
  }

  set(resource: Resource) {
    const key = this.getTrieIdentifier(resource.uri.path);
    const bucket = this._resources.get(key) ?? [];
    const index = bucket.findIndex(r => r.uri.path === resource.uri.path);
    const old = index >= 0 ? bucket[index] : null;
    if (index >= 0) {
      bucket[index] = resource;
    } else {
      bucket.push(resource);
    }
    this._resources.set(key, bucket);
    this._registerDirectoryIndex(resource);

    isSome(old)
      ? this.onDidUpdateEmitter.fire({ old: old, new: resource })
      : this.onDidAddEmitter.fire(resource);
    return this;
  }

  delete(uri: URI) {
    const key = this.getTrieIdentifier(uri);
    const bucket = this._resources.get(key) ?? [];
    let index = bucket.findIndex(r => r.uri.path === uri.path);
    if (index < 0 && bucket.length === 1) {
      index = 0;
    }
    const deleted = index >= 0 ? bucket[index] : null;
    if (index >= 0) {
      bucket.splice(index, 1);
      bucket.length > 0
        ? this._resources.set(key, bucket)
        : this._resources.delete(key);
    }
    this._unregisterDirectoryIndex(uri);

    isSome(deleted) && this.onDidDeleteEmitter.fire(deleted);
    return deleted ?? null;
  }

  clear() {
    const resources = Array.from(this._resources.values()).flat();
    this._resources.clear();
    this._directoryIndex.clear();

    resources.forEach(resource => {
      this.onDidDeleteEmitter.fire(resource);
    });
  }

  private _directoryIndexPriority(uri: URI): number {
    const ext = uri.getExtension();
    if (!ext) return -1;
    const name = uri.getBasename().slice(0, -ext.length).toLowerCase();
    return FoamWorkspace.DIRECTORY_INDEX_NAMES.indexOf(name);
  }

  public isDirectoryIndexFile(uri: URI): boolean {
    return this._directoryIndexPriority(uri) !== -1;
  }

  private _registerDirectoryIndex(resource: Resource): void {
    if (resource.type !== 'note') return;
    const priority = this._directoryIndexPriority(resource.uri);
    if (priority === -1) return;

    const dirPath = normalize(resource.uri.getDirectory().path);
    const currentOwnerUri = this._directoryIndex.get(dirPath);
    if (currentOwnerUri) {
      const currentPriority = this._directoryIndexPriority(currentOwnerUri);
      if (priority >= currentPriority) return;
    }
    this._directoryIndex.set(dirPath, resource.uri);
  }

  private _unregisterDirectoryIndex(uri: URI): void {
    const priority = this._directoryIndexPriority(uri);
    if (priority === -1) return;

    const dirPath = normalize(uri.getDirectory().path);
    const currentOwnerUri = this._directoryIndex.get(dirPath);
    if (
      !currentOwnerUri ||
      normalize(currentOwnerUri.path) !== normalize(uri.path)
    )
      return;

    const nextOwner = this.list()
      .filter(r => normalize(r.uri.getDirectory().path) === dirPath)
      .map(r => ({
        resource: r,
        priority: this._directoryIndexPriority(r.uri),
      }))
      .filter(({ priority }) => priority !== -1)
      .sort((a, b) => a.priority - b.priority)[0]?.resource;

    if (nextOwner) {
      this._directoryIndex.set(dirPath, nextOwner.uri);
    } else {
      this._directoryIndex.delete(dirPath);
    }
  }

  /**
   * Returns the directory index file for the given absolute directory path,
   * or null if none exists.
   */
  public findByDirectory(dirPath: string): Resource | null {
    const ownerUri = this._directoryIndex.get(normalize(dirPath));
    if (!ownerUri) return null;
    return this.getResourceByPath(ownerUri);
  }

  /**
   * Returns all directory index resources whose directory path ends with the
   * given identifier, sorted by path.
   */
  public listByDirectoryIdentifier(identifier: string): Resource[] {
    const normalizedId = normalize(identifier);
    const results: Resource[] = [];
    for (const [dirPath, uri] of this._directoryIndex.entries()) {
      if (dirPath === normalizedId || dirPath.endsWith('/' + normalizedId)) {
        const resource = this.getResourceByPath(uri);
        if (resource) results.push(resource);
      }
    }
    return results.sort(Resource.sortByPath);
  }

  public exists(uri: URI): boolean {
    return isSome(this.find(uri));
  }

  public list(): Resource[] {
    return Array.from(this._resources.values()).flat();
  }

  public resources(): IterableIterator<Resource> {
    const resources: Array<Resource> = Array.from(this._resources.values())
      .flat()
      .sort(Resource.sortByPath);

    return resources.values();
  }

  public get(uri: URI): Resource {
    const note = this.find(uri);
    if (isSome(note)) {
      return note;
    } else {
      throw new Error('Resource not found: ' + uri.path);
    }
  }

  public listByIdentifier(identifier: string): Resource[] {
    const needle = this.getTrieIdentifier(identifier);
    const mdNeedle =
      getExtension(normalize(identifier)) !== this.defaultExtension
        ? this.getTrieIdentifier(identifier + this.defaultExtension)
        : undefined;

    let resources: Resource[] = [];

    this._resources.find(needle).forEach(elm => resources.push(...elm[1]));

    if (mdNeedle) {
      this._resources.find(mdNeedle).forEach(elm => resources.push(...elm[1]));
    }

    if (resources.length > 1) {
      const suffix = '/' + identifier;
      resources = resources.filter(
        r =>
          r.uri.path.endsWith(suffix) ||
          r.uri.path.endsWith(suffix + this.defaultExtension)
      );
    }

    return resources.sort(Resource.sortByPath);
  }

  /**
   * Returns the minimal identifier for the given resource
   */
  public getIdentifier(forResource: URI, exclude?: URI[]): string {
    const amongst: URI[] = [];
    const basename = forResource.getBasename();

    this.listByIdentifier(basename).forEach(res => {
      if (res.uri.isEqual(forResource)) {
        return;
      }

      if (exclude && exclude.find(ex => ex.isEqual(res.uri))) {
        return;
      }
      amongst.push(res.uri);
    });

    return this.getIdentifierAmongst(
      forResource,
      amongst.map(uri => uri.path)
    );
  }

  /**
   * Returns the minimal identifier for each of the given resources, in order,
   * as {@link getIdentifier} computes it for one.
   */
  public getIdentifiers(forResources: URI[]): string[] {
    const adjacentPaths = new Map<string, Map<string, string[]>>();
    for (const uri of forResources) {
      const basename = uri.getBasename();
      if (adjacentPaths.has(basename)) {
        continue;
      }
      const sorted = this.listByIdentifier(basename)
        .map(r => ({
          path: r.uri.path,
          key: r.uri.path.split('/').reverse().join('\0'),
        }))
        .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
        .map(({ path }) => path);
      adjacentPaths.set(
        basename,
        new Map(
          sorted.map((path, i) => [
            path,
            [sorted[i - 1], sorted[i + 1]].filter(isSome),
          ])
        )
      );
    }

    return forResources.map(uri => {
      const amongst = adjacentPaths.get(uri.getBasename())?.get(uri.path);
      return amongst
        ? this.getIdentifierAmongst(uri, amongst)
        : this.getIdentifier(uri);
    });
  }

  private getIdentifierAmongst(forResource: URI, amongst: string[]): string {
    let identifier = FoamWorkspace.getShortestIdentifier(
      forResource.path,
      amongst
    );
    identifier = changeExtension(identifier, this.defaultExtension, '');
    if (forResource.fragment) {
      identifier += `#${forResource.fragment}`;
    }
    return identifier;
  }

  /**
   * Returns the shortest unambiguous directory-style identifier for a directory index file
   * (e.g. `bar` or `zoo/bar`), or null if the resource is not the current directory index owner.
   */
  public getDirectoryIdentifier(forResource: URI): string | null {
    const dirPath = normalize(forResource.getDirectory().path);
    const ownerUri = this._directoryIndex.get(dirPath);
    if (!ownerUri || normalize(ownerUri.path) !== normalize(forResource.path)) {
      return null;
    }
    const otherDirPaths = Array.from(this._directoryIndex.keys()).filter(
      dp => dp !== dirPath
    );
    return FoamWorkspace.getShortestIdentifier(dirPath, otherDirPaths);
  }

  private getTrieIdentifier(reference: URI | string): string {
    const path = typeof reference === 'string' ? reference : reference.path;

    let reversedPath = normalize(path).split('/').reverse().join('/');

    if (reversedPath.indexOf('/') < 0) {
      reversedPath = reversedPath + '/';
    }

    return reversedPath;
  }

  private getResourceByPath(reference: URI | string): Resource | null {
    const path = typeof reference === 'string' ? reference : reference.path;
    const bucket = this._resources.get(this.getTrieIdentifier(path)) ?? [];
    return (
      bucket.find(r => r.uri.path === path) ??
      (bucket.length === 1 ? bucket[0] : null)
    );
  }

  public find(reference: URI | string, baseUri?: URI): Resource | null {
    if (typeof reference !== 'string') {
      return this.getResourceByPath(reference);
    }
    let resource: Resource | null = null;
    const [path, fragment] = reference.split('#');
    if (FoamWorkspace.isIdentifier(path)) {
      resource = this.listByIdentifier(path)[0];
    } else {
      const candidates = [path, path + this.defaultExtension];
      for (const candidate of candidates) {
        if (isAbsolute(candidate)) {
          const resolvedUri = this.resolveUri(candidate, baseUri);
          resource = this.getResourceByPath(resolvedUri);
          if (!resource && this.roots.length > 1) {
            for (let i = 1; i < this.roots.length; i++) {
              const altUri = this.roots[i].joinPath(candidate);
              resource = this.getResourceByPath(altUri);
              if (resource) {
                break;
              }
            }
          }
        } else {
          const resolvedUri = isSome(baseUri)
            ? baseUri.resolve(candidate)
            : null;
          resource = resolvedUri ? this.getResourceByPath(resolvedUri) : null;
        }
        if (resource) {
          break;
        }
      }
    }
    if (resource && fragment) {
      resource = {
        ...resource,
        uri: resource.uri.with({ fragment: fragment }),
      };
    }
    return resource ?? null;
  }

  public resolveLink(resource: Resource, link: ResourceLink): URI {
    for (const provider of this.providers) {
      if (provider.supports(resource.uri)) {
        return provider.resolveLink(this, resource, link);
      }
    }
    throw new Error(
      `Couldn't find provider for resource "${resource.uri.toString()}"`
    );
  }

  public fetch(uri: URI): Promise<Resource | null> {
    for (const provider of this.providers) {
      if (provider.supports(uri)) {
        return provider.fetch(uri);
      }
    }
    return Promise.resolve(null);
  }

  /**
   * Fetches the resource at `uri` and adds it to the workspace. Resolves to
   * null, adding nothing, when no provider supports `uri` or it isn't found.
   */
  public async fetchAndSet(uri: URI): Promise<Resource | null> {
    const resource = await this.fetch(uri);
    resource && this.set(resource);
    return resource;
  }

  public readAsMarkdown(uri: URI): Promise<string | null> {
    for (const provider of this.providers) {
      if (provider.supports(uri)) {
        return provider.readAsMarkdown(uri);
      }
    }
    return Promise.resolve(null);
  }

  public dispose(): void {
    this.providers.forEach(p => p.dispose());
    this.providers = [];
    this.onDidAddEmitter.dispose();
    this.onDidDeleteEmitter.dispose();
    this.onDidUpdateEmitter.dispose();
  }

  static isIdentifier(path: string): boolean {
    return !(
      path.startsWith('/') ||
      path.startsWith('./') ||
      path.startsWith('../')
    );
  }

  /**
   * Returns the minimal identifier for the given string amongst others
   */
  static getShortestIdentifier(forPath: string, amongst: string[]): string {
    const needleTokens = forPath.split('/').reverse();
    const haystack = amongst
      .filter(value => value !== forPath)
      .map(value => value.split('/').reverse());

    let tokenIndex = 0;
    let res = needleTokens;
    while (tokenIndex < needleTokens.length) {
      for (let j = haystack.length - 1; j >= 0; j--) {
        if (
          haystack[j].length < tokenIndex ||
          needleTokens[tokenIndex] !== haystack[j][tokenIndex]
        ) {
          haystack.splice(j, 1);
        }
      }
      if (haystack.length === 0) {
        res = needleTokens.splice(0, tokenIndex + 1);
        break;
      }
      tokenIndex++;
    }
    const identifier = res
      .filter(token => token.trim() !== '')
      .reverse()
      .join('/');

    return identifier;
  }

  /**
   * Loads the files `dataStore` lists that `matcher` matches.
   */
  static async fromProviders(
    roots: URI[],
    providers: ResourceProvider[],
    dataStore: IDataStore,
    matcher: IMatcher,
    defaultExtension: string = '.md',
    fetchConcurrency: number = 256
  ): Promise<FoamWorkspace> {
    const workspace = new FoamWorkspace(roots, defaultExtension);
    for (const provider of providers) {
      workspace.registerProvider(provider);
    }
    const files = matcher.match(await dataStore.list());
    await mapWithConcurrency(files, fetchConcurrency, f =>
      workspace.fetchAndSet(f)
    );
    return workspace;
  }
}

const normalize = (v: string) => v.toLocaleLowerCase();

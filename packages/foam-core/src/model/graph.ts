import { Resource, ResourceLink } from './note';
import { URI } from './uri';
import { FoamWorkspace } from './workspace';
import { IDisposable } from '../common/lifecycle';
import { Logger } from '../utils/log';
import { Emitter } from '../common/event';

export type Connection = {
  source: URI;
  target: URI;
  link: ResourceLink;
};

const pathToPlaceholderId = (value: string) => value;
const uriToPlaceholderId = (uri: URI) => pathToPlaceholderId(uri.path);

export class FoamGraph implements IDisposable {
  public readonly placeholders: Map<string, URI> = new Map();
  public readonly links: Map<string, Connection[]> = new Map();
  public readonly backlinks: Map<string, Connection[]> = new Map();

  private onDidUpdateEmitter = new Emitter<void>();
  onDidUpdate = this.onDidUpdateEmitter.event;

  private disposables: IDisposable[] = [];

  constructor(private readonly workspace: FoamWorkspace) {}

  public contains(uri: URI): boolean {
    return this.getConnections(uri).length > 0;
  }

  public getAllNodes(): URI[] {
    return [
      ...Array.from(this.placeholders.values()),
      ...this.workspace.list().map(r => r.uri),
    ];
  }

  public getAllConnections(): Connection[] {
    return Array.from(this.links.values()).flat();
  }

  public getConnections(uri: URI): Connection[] {
    return [
      ...(this.links.get(uri.path) || []),
      ...(this.backlinks.get(uri.path) || []).filter(
        c => c.source.path !== uri.path
      ),
    ];
  }

  public getLinks(uri: URI): Connection[] {
    return this.links.get(uri.path) ?? [];
  }

  public getBacklinks(uri: URI): Connection[] {
    return this.backlinks.get(uri.path) ?? [];
  }

  /**
   * Computes all the links in the workspace, connecting notes and
   * creating placeholders.
   *
   * @param keepMonitoring whether to recompute the links when the workspace changes
   */
  public static fromWorkspace(
    workspace: FoamWorkspace,
    keepMonitoring = false
  ): FoamGraph {
    const graph = new FoamGraph(workspace);
    graph.update();
    if (keepMonitoring) {
      graph.monitor();
    }
    return graph;
  }

  /**
   * Like {@link fromWorkspace}, but connects the resources `batchSize` at a
   * time and awaits `pause` between batches. The workspace must not change
   * until the returned promise settles.
   */
  public static async fromWorkspaceInBatches(
    workspace: FoamWorkspace,
    options: {
      batchSize: number;
      pause: () => Promise<void>;
      keepMonitoring?: boolean;
    }
  ): Promise<FoamGraph> {
    const graph = new FoamGraph(workspace);
    let connected = 0;
    for (const resource of workspace.resources()) {
      graph.connectResource(resource);
      if (++connected % options.batchSize === 0) {
        await options.pause();
      }
    }
    graph.onDidUpdateEmitter.fire();
    if (options.keepMonitoring) {
      graph.monitor();
    }
    return graph;
  }

  private monitor() {
    this.disposables.push(
      this.workspace.onDidAdd(resource => this.onResourceAdded(resource)),
      this.workspace.onDidUpdate(({ old, new: updated }) =>
        this.onResourceUpdated(old, updated)
      ),
      this.workspace.onDidDelete(resource => this.onResourceDeleted(resource))
    );
  }

  /**
   * Rebuilds the whole graph from the workspace.
   */
  public update() {
    const start = Date.now();
    this.backlinks.clear();
    this.links.clear();
    this.placeholders.clear();

    for (const resource of this.workspace.resources()) {
      this.connectResource(resource);
    }

    const end = Date.now();
    Logger.debug(`Graph updated in ${end - start}ms`);
    this.onDidUpdateEmitter.fire();
  }

  private onResourceUpdated(old: Resource, updated: Resource) {
    this.disconnectResource(old.uri);
    this.connectResource(updated);
    this.onDidUpdateEmitter.fire();
  }

  private onResourceAdded(resource: Resource) {
    this.reconnectAffectedPlaceholderSources();
    this.reconnectCompetingTargetSources(resource);
    this.connectResource(resource);
    this.onDidUpdateEmitter.fire();
  }

  private onResourceDeleted(resource: Resource) {
    const affectedSources = this.sourcesLinkingTo(resource.uri);
    this.disconnectResource(resource.uri);
    this.reconnectSources(affectedSources);
    this.onDidUpdateEmitter.fire();
  }

  private sourcesLinkingTo(target: URI): URI[] {
    const seen = new Map<string, URI>();
    for (const c of this.backlinks.get(target.path) ?? []) {
      seen.set(c.source.path, c.source);
    }
    return Array.from(seen.values());
  }

  private reconnectAffectedPlaceholderSources() {
    const affected = new Map<string, URI>();
    for (const placeholder of this.placeholders.values()) {
      for (const source of this.sourcesLinkingTo(placeholder)) {
        affected.set(source.path, source);
      }
    }
    this.reconnectSources(Array.from(affected.values()));
  }

  private reconnectCompetingTargetSources(resource: Resource) {
    const affected = new Map<string, URI>();
    const collect = (target: URI) => {
      for (const source of this.sourcesLinkingTo(target)) {
        affected.set(source.path, source);
      }
    };

    for (const competitor of this.workspace.listByIdentifier(
      resource.uri.getBasename()
    )) {
      if (!competitor.uri.isEqual(resource.uri)) {
        collect(competitor.uri);
      }
    }

    if (this.workspace.isDirectoryIndexFile(resource.uri)) {
      const dirName = resource.uri.getDirectory().getBasename().toLowerCase();
      for (const connections of this.backlinks.values()) {
        const target = connections[0]?.target;
        if (!target || target.isPlaceholder() || target.isEqual(resource.uri)) {
          continue;
        }
        const segments = target.path.toLowerCase().split('/');
        const basename = segments[segments.length - 1] ?? '';
        const parentDir = segments[segments.length - 2] ?? '';
        const isIndexCandidate = FoamWorkspace.DIRECTORY_INDEX_NAMES.some(
          name => basename.startsWith(name + '.')
        );
        if (parentDir === dirName && isIndexCandidate) {
          collect(target);
        }
      }
    }

    this.reconnectSources(Array.from(affected.values()));
  }

  private reconnectSources(sources: URI[]) {
    for (const source of sources) {
      const resource = this.workspace.find(source);
      if (resource) {
        this.disconnectResource(resource.uri);
        this.connectResource(resource);
      }
    }
  }

  /**
   * The connections of a resource's (non-external) links. A link that fails
   * to resolve is logged and left out.
   */
  public static resolveLinks(
    workspace: FoamWorkspace,
    resource: Resource
  ): Connection[] {
    const connections: Connection[] = [];
    for (const link of resource.links) {
      try {
        if (link.type === 'external') {
          continue;
        }
        const target = workspace.resolveLink(resource, link);
        connections.push({ source: resource.uri, target, link });
      } catch (e) {
        Logger.error(
          `Error while resolving link ${
            link.rawText
          } in ${resource.uri.toFsPath()}, skipping.`,
          link,
          e
        );
      }
    }
    return connections;
  }

  private connectResource(resource: Resource) {
    for (const connection of FoamGraph.resolveLinks(this.workspace, resource)) {
      this.connect(connection);
    }
  }

  private disconnectResource(source: URI) {
    const outgoing = this.links.get(source.path) ?? [];
    for (const connection of outgoing) {
      const targetPath = connection.target.path;
      const targetBacklinks = this.backlinks.get(targetPath);
      if (targetBacklinks) {
        const remaining = targetBacklinks.filter(
          c => c.source.path !== source.path
        );
        if (remaining.length > 0) {
          this.backlinks.set(targetPath, remaining);
        } else {
          this.backlinks.delete(targetPath);
          if (connection.target.isPlaceholder()) {
            this.placeholders.delete(uriToPlaceholderId(connection.target));
          }
        }
      }
    }
    this.links.delete(source.path);
  }

  private connect(connection: Connection) {
    const { source, target } = connection;

    if (!this.links.has(source.path)) {
      this.links.set(source.path, []);
    }
    this.links.get(source.path)?.push(connection);

    if (!this.backlinks.has(target.path)) {
      this.backlinks.set(target.path, []);
    }
    this.backlinks.get(target.path)?.push(connection);

    if (target.isPlaceholder()) {
      this.placeholders.set(uriToPlaceholderId(target), target);
    }
    return this;
  }

  public dispose(): void {
    this.onDidUpdateEmitter.dispose();
    this.disposables.forEach(d => d.dispose());
    this.disposables = [];
  }
}

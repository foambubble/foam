import { IDisposable } from '../common/lifecycle';
import { Event } from '../common/event';
import { IDataStore, IMatcher, IWatcher } from '../services/datastore';
import { URI } from './uri';
import { FoamWorkspace } from './workspace';
import { FoamGraph } from './graph';
import { ResourceParser } from './note';
import { ResourceProvider } from './provider';
import { FoamTags } from './tags';
import { Logger, withTiming, withTimingAsync } from '../utils/log';
import { GlobMatcher } from '../services/glob-matcher';
import { createMarkdownParser } from '../services/markdown-parser';
import { MarkdownResourceProvider } from '../services/markdown-provider';
import {
  AttachmentResourceProvider,
  defaultAttachmentExtensions,
} from '../services/attachment-provider';
import { ALWAYS_EXCLUDED } from '../vscode-settings';
import { getDirectory } from '../utils/path';

export interface Services {
  dataStore: IDataStore;
  parser: ResourceParser;
  matcher: IMatcher;
}

const CREATE_DEBOUNCE_MS = 100;

export interface Foam extends IDisposable {
  services: Services;
  workspace: FoamWorkspace;
  graph: FoamGraph;
  tags: FoamTags;
}

export interface BootstrapOptions {
  roots: URI[];
  dataStore: IDataStore;
  /**
   * Which of the files the data store lists belong to the workspace.
   * Defaults to every file under `roots` except {@link ALWAYS_EXCLUDED}.
   */
  matcher?: IMatcher;
  /** Keeps the workspace in sync with changes; without one it is a snapshot */
  watcher?: IWatcher;
  /** Defaults to `createMarkdownParser()` */
  parser?: ResourceParser;
  /**
   * Defaults to `.md` notes, plus images and
   * {@link defaultAttachmentExtensions} as attachments
   */
  providers?: ResourceProvider[];
  /** Extension given to new notes. Defaults to `.md` */
  defaultExtension?: string;
  /** Level at which load timings are logged. Defaults to `info` */
  timingLogLevel?: 'debug' | 'info' | 'off';
  /** How many files are read at once while loading. Defaults to 256 */
  fetchConcurrency?: number;
}

export const bootstrap = async ({
  roots,
  dataStore,
  matcher = new GlobMatcher(
    roots.map(uri => ({ uri, include: ['**/*'], exclude: ALWAYS_EXCLUDED }))
  ),
  watcher,
  parser = createMarkdownParser(),
  providers = [
    new MarkdownResourceProvider(dataStore, parser),
    new AttachmentResourceProvider(defaultAttachmentExtensions),
  ],
  defaultExtension = '.md',
  timingLogLevel = 'info',
  fetchConcurrency = 256,
}: BootstrapOptions) => {
  const workspace = await withTimingAsync(
    () =>
      FoamWorkspace.fromProviders(
        roots,
        providers,
        dataStore,
        matcher,
        defaultExtension,
        fetchConcurrency
      ),
    ms =>
      timingLogLevel === 'off'
        ? null
        : Logger[timingLogLevel](`Workspace loaded in ${ms}ms`)
  );

  const graph = withTiming(
    () => FoamGraph.fromWorkspace(workspace, true),
    ms =>
      timingLogLevel === 'off'
        ? null
        : Logger[timingLogLevel](`Graph loaded in ${ms}ms`)
  );

  const tags = withTiming(
    () => FoamTags.fromWorkspace(workspace, true),
    ms =>
      timingLogLevel === 'off'
        ? null
        : Logger[timingLogLevel](`Tags loaded in ${ms}ms`)
  );

  const subscriptions: IDisposable[] = [];

  if (watcher) {
    let turn = 0;
    let pendingReads = 0;
    const deletedAt = new Map<string, number>();
    const recordDeletion = (path: string) => {
      if (pendingReads > 0) {
        deletedAt.set(path.replace(/\/$/, ''), ++turn);
      }
    };
    const requestRead = () => {
      pendingReads++;
      return ++turn;
    };
    const settleRead = () => {
      if (--pendingReads === 0) {
        deletedAt.clear();
      }
    };
    const isDeletedSince = (uri: URI, requestedAt: number) => {
      let path = uri.path;
      for (;;) {
        if ((deletedAt.get(path) ?? 0) > requestedAt) {
          return true;
        }
        const parent = getDirectory(path);
        if (parent === path) {
          return false;
        }
        path = parent;
      }
    };
    subscriptions.push(
      workspace.onDidDelete(resource => recordDeletion(resource.uri.path))
    );
    const fetchAndSetUnlessDeleted = async (uri: URI, requestedAt: number) => {
      try {
        const resource = await workspace.fetch(uri);
        if (resource && !isDeletedSince(uri, requestedAt)) {
          workspace.set(resource);
        }
      } finally {
        settleRead();
      }
    };

    const pendingChanges = new Map<string, Promise<unknown>>();
    subscriptions.push(
      watcher.onDidChange(uri => {
        if (matcher.isMatch(uri)) {
          const key = uri.toString();
          const requestedAt = requestRead();
          const next = (pendingChanges.get(key) ?? Promise.resolve()).then(() =>
            fetchAndSetUnlessDeleted(uri, requestedAt)
          );
          pendingChanges.set(key, next);
          void next.finally(() => {
            if (pendingChanges.get(key) === next) {
              pendingChanges.delete(key);
            }
          });
        }
      })
    );

    const onDidCreateBatch = Event.debounce<
      URI,
      { uri: URI; requestedAt: number }[]
    >(
      watcher.onDidCreate,
      (batch, uri) => [...(batch ?? []), { uri, requestedAt: requestRead() }],
      CREATE_DEBOUNCE_MS
    );
    subscriptions.push(
      onDidCreateBatch(async creates => {
        await matcher.refresh();
        for (const { uri, requestedAt } of creates) {
          if (matcher.isMatch(uri)) {
            await fetchAndSetUnlessDeleted(uri, requestedAt);
          } else {
            settleRead();
          }
        }
      })
    );

    subscriptions.push(
      watcher.onDidDelete(uri => {
        // A watcher may report a folder deleted, moved or renamed as one
        // event, without its files
        const folderPrefix = uri.path.endsWith('/') ? uri.path : uri.path + '/';
        recordDeletion(uri.path);
        if (workspace.delete(uri)) {
          return;
        }
        for (const resource of workspace.list()) {
          if (resource.uri.path.startsWith(folderPrefix)) {
            workspace.delete(resource.uri);
          }
        }
      })
    );
  }

  const foam: Foam = {
    workspace,
    graph,
    tags,
    services: {
      parser,
      dataStore,
      matcher,
    },
    dispose: () => {
      subscriptions.forEach(s => s.dispose());
      tags.dispose();
      graph.dispose();
      workspace.dispose();
    },
  };

  return foam;
};

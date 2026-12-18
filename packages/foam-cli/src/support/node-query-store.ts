import { AlwaysIncludeMatcher, QueryStore, URI } from '@foam/core';
import { NodeFileDataStore } from './filesystem';

export function createNodeQueryStore(workspaceRoot: URI): QueryStore {
  const dataStore = new NodeFileDataStore(
    workspaceRoot.toFsPath(),
    [],
    new AlwaysIncludeMatcher()
  );
  return new QueryStore(dataStore, workspaceRoot);
}

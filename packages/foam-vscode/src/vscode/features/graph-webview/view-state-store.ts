import { Memento } from 'vscode';
import type { GraphViewState } from '@foam/graph-view/protocol' with {
  'resolution-mode': 'import',
};

export const VIEW_STATE_KEY = 'foam.graph.viewState';

type StoredViewStates = Record<string, Record<string, unknown>>;

export function getViewState(
  memento: Memento,
  viewName: string
): GraphViewState | undefined {
  const all = memento.get<StoredViewStates>(VIEW_STATE_KEY, {});
  return all[viewName] as GraphViewState | undefined;
}

export async function clearViewState(
  memento: Memento,
  viewName: string
): Promise<void> {
  const { [viewName]: _cleared, ...rest } = memento.get<StoredViewStates>(
    VIEW_STATE_KEY,
    {}
  );
  await memento.update(VIEW_STATE_KEY, rest);
}

export async function saveViewState(
  memento: Memento,
  viewName: string,
  state: GraphViewState
): Promise<void> {
  const all = memento.get<StoredViewStates>(VIEW_STATE_KEY, {});
  const existing = all[viewName] ?? {};
  const merged: Record<string, unknown> = { ...existing, ...state };
  if (existing.showNodesOfType || state.showNodesOfType) {
    merged.showNodesOfType = {
      ...(existing.showNodesOfType as Record<string, boolean> | undefined),
      ...state.showNodesOfType,
    };
  }
  await memento.update(VIEW_STATE_KEY, {
    ...all,
    [viewName]: merged,
  });
}

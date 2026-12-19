import * as vscode from 'vscode';
import { BaseTreeProvider } from './base-tree-provider';
import { BaseTreeItem, ResourceTreeItem } from './tree-view-utils';

export interface Folder<T> {
  children: {
    [basename: string]: Folder<T>;
  };
  value?: T;
  path: string[];
}

export class FolderTreeItem<T> extends vscode.TreeItem {
  collapsibleState = vscode.TreeItemCollapsibleState.Collapsed;
  contextValue = 'folder';

  constructor(
    public node: Folder<T>,
    public name: string,
    public parentElement?: FolderTreeItem<T>
  ) {
    super(name, vscode.TreeItemCollapsibleState.Collapsed);
  }
}

export abstract class FolderTreeProvider<
  I extends vscode.TreeItem,
  T,
> extends BaseTreeProvider<I> {
  protected root: Folder<T> = { children: {}, path: [] };
  public nValues = 0;

  refresh(): void {
    const values = this.getValues();
    this.nValues = values.length;
    this.createTree(values, this.getFilterFn());
    this.postCreateTree();
    super.refresh();
  }

  /** Runs after `createTree`, before the change event fires. */
  protected postCreateTree(): void {}

  getParent(element: I | FolderTreeItem<T>): vscode.ProviderResult<I> {
    if (element instanceof ResourceTreeItem) {
      return Promise.resolve(element.parent as I);
    }
    if (element instanceof FolderTreeItem) {
      return Promise.resolve(element.parentElement as any);
    }
  }

  createFolderTreeItem(
    node: Folder<T>,
    name: string,
    parent: FolderTreeItem<T>
  ) {
    return new FolderTreeItem<T>(node, name, parent);
  }

  async getChildren(item?: I): Promise<I[]> {
    if (item instanceof BaseTreeItem) {
      return item.getChildren() as Promise<I[]>;
    }

    const parent: Folder<T> = (item as any)?.node ?? this.root;

    const children: vscode.TreeItem[] = Object.keys(parent?.children ?? []).map(
      name => {
        const node = parent.children[name];
        if (node.value != null) {
          return this.createValueTreeItem(node.value, undefined, node);
        } else {
          return this.createFolderTreeItem(
            node,
            name,
            item as unknown as FolderTreeItem<T>
          );
        }
      }
    );

    return children.sort((a, b) => sortFolderTreeItems(a, b)) as any;
  }

  createTree(values: T[], filterFn: (value: T) => boolean): Folder<T> {
    const root: Folder<T> = {
      children: {},
      path: [],
    };

    for (const r of values) {
      const parts = this.valueToPath(r);
      let currentNode: Folder<T> = root;

      parts.forEach((part, index) => {
        if (!currentNode.children[part]) {
          if (index < parts.length - 1) {
            currentNode.children[part] = {
              children: {},
              path: parts.slice(0, index + 1),
            };
          } else if (filterFn(r)) {
            currentNode.children[part] = {
              children: {},
              path: parts.slice(0, index + 1),
              value: r,
            };
          }
        }
        currentNode = currentNode.children[part];
      });
    }

    this.root = root;
    return root;
  }

  getTreeItemsHierarchy(path: string[]): vscode.TreeItem[] {
    const treeItemsHierarchy: vscode.TreeItem[] = [];
    let currentNode: Folder<T> = this.root;

    for (const part of path) {
      if (currentNode.children[part] !== undefined) {
        currentNode = currentNode.children[part] as Folder<T>;
        if (currentNode.value) {
          treeItemsHierarchy.push(
            this.createValueTreeItem(
              currentNode.value,
              treeItemsHierarchy[
                treeItemsHierarchy.length - 1
              ] as FolderTreeItem<T>,
              currentNode
            )
          );
        } else {
          treeItemsHierarchy.push(
            new FolderTreeItem(
              currentNode,
              part,
              treeItemsHierarchy[
                treeItemsHierarchy.length - 1
              ] as FolderTreeItem<T>
            )
          );
        }
      } else {
        return [];
      }
    }

    return treeItemsHierarchy;
  }

  findTreeItemByPath(path: string[]): Promise<I | undefined> {
    return Promise.resolve(
      this.getTreeItemsHierarchy(path).pop() as I | undefined
    );
  }

  /** Hides the values it rejects, but not their folders. */
  getFilterFn(): (value: T) => boolean {
    return () => true;
  }

  abstract valueToPath(value: T): string[];

  abstract getValues(): T[];

  abstract createValueTreeItem(
    value: T,
    parent: FolderTreeItem<T> | undefined,
    node: Folder<T>
  ): I;
}

export function walk<T, R>(node: Folder<T>, fn: (value: T) => R): R[] {
  const results: R[] = [];

  function traverse(node: Folder<T>) {
    if (node.value) {
      results.push(fn(node.value));
    }

    Object.values(node.children).forEach(child => {
      traverse(child);
    });
  }

  traverse(node);

  return results;
}

/**
 * Removes, in place, the folders with no value in their subtree. `false` when
 * that is true of `node` itself.
 */
export function pruneEmptyFolders<T>(node: Folder<T>): boolean {
  for (const key of Object.keys(node.children)) {
    if (!pruneEmptyFolders(node.children[key])) {
      delete node.children[key];
    }
  }
  return node.value != null || Object.keys(node.children).length > 0;
}

function sortFolderTreeItems(a: vscode.TreeItem, b: vscode.TreeItem): number {
  if (a instanceof FolderTreeItem && b instanceof FolderTreeItem) {
    return a.label!.toString().localeCompare(b.label!.toString());
  }

  if (a instanceof FolderTreeItem) {
    return -1;
  }

  if (b instanceof FolderTreeItem) {
    return 1;
  }

  return a.label!.toString().localeCompare(b.label!.toString());
}

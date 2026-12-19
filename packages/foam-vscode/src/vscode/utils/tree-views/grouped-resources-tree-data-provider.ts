import * as path from 'path';
import * as vscode from 'vscode';
import { URI } from '@foam/core';
import { IMatcher } from '@foam/core';
import { UriTreeItem } from './tree-view-utils';
import { ContextMemento } from '../vsc-utils';
import {
  FolderTreeItem,
  FolderTreeProvider,
  Folder,
} from './folder-tree-provider';

export interface GroupedResourcesConfig {
  exclude: string[];
}

type GroupedResourceTreeItem = UriTreeItem | FolderTreeItem<URI>;

export abstract class GroupedResourcesTreeDataProvider extends FolderTreeProvider<
  GroupedResourceTreeItem,
  URI
> {
  public groupBy: ContextMemento<'off' | 'folder'>;

  /**
   * Registers the commands `foam-vscode.views.<providerId>.group-by:folder`
   * and `foam-vscode.views.<providerId>.group-by:off`, which `package.json`
   * must declare; `providerId` must be unique.
   */
  constructor(
    protected providerId: string,
    protected state: vscode.Memento,
    private matcher: IMatcher
  ) {
    super();
    this.groupBy = new ContextMemento<'off' | 'folder'>(
      this.state,
      `foam-vscode.views.${this.providerId}.group-by`,
      'folder'
    );

    this.disposables.push(
      vscode.commands.registerCommand(
        `foam-vscode.views.${this.providerId}.group-by:folder`,
        async () => {
          await this.groupBy.update('folder');
          this.refresh();
        }
      ),
      vscode.commands.registerCommand(
        `foam-vscode.views.${this.providerId}.group-by:off`,
        async () => {
          await this.groupBy.update('off');
          this.refresh();
        }
      )
    );
  }

  valueToPath(value: URI) {
    const p = vscode.workspace.asRelativePath(
      value.path,
      vscode.workspace.workspaceFolders!.length > 1
    );
    if (this.groupBy.get() === 'folder') {
      const { dir, base } = path.parse(p);
      return [dir, base];
    }
    return [p];
  }

  getValues(): URI[] {
    const uris = this.getUris();
    return uris.filter(uri => this.matcher.isMatch(uri));
  }

  createFolderTreeItem(
    node: Folder<URI>,
    name: string,
    parent: FolderTreeItem<URI>
  ) {
    const item = super.createFolderTreeItem(node, name, parent);
    item.label = item.label || '(Not Created)';
    item.description = `(${Object.keys(node.children).length})`;
    return item;
  }

  /** Unfiltered: the provider applies the matcher. */
  abstract getUris(): URI[];
}

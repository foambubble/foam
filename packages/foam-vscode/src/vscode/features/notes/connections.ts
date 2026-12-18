import * as vscode from 'vscode';
import { URI } from '@foam/core';
import { Foam } from '@foam/core';
import { FoamWorkspace } from '@foam/core';
import { Connection, FoamGraph } from '@foam/core';
import { Range } from '@foam/core';
import { ContextMemento } from '../../utils/vsc-utils';
import {
  BaseTreeItem,
  ResourceRangeTreeItem,
  ResourceTreeItem,
  UriTreeItem,
  createConnectionItemsForResource,
} from '../../utils/tree-views/tree-view-utils';
import { BaseTreeProvider } from '../../utils/tree-views/base-tree-provider';
import { isNone } from '@foam/core';
import {
  getActiveTabUri,
  getWorkspaceDefaultScheme,
  onDidChangeActiveTab,
} from '../../services/editor';
import { instrumentTreeView } from '../../services/telemetry';

export default async function activate(
  context: vscode.ExtensionContext,
  foamPromise: Promise<Foam>
) {
  const foam = await foamPromise;
  const provider = new ConnectionsTreeDataProvider(
    foam.workspace,
    foam.graph,
    context.globalState
  );
  const treeView = vscode.window.createTreeView('foam-vscode.connections', {
    treeDataProvider: provider,
    showCollapseAll: true,
  });

  const onActiveTabChanged = async () => {
    const next = getActiveTabUri(foam.workspace);
    if (next === undefined) {
      return;
    }
    if (provider.target?.toString() === next.toString()) {
      return;
    }
    provider.target = next;
    await provider.refresh();
  };

  onActiveTabChanged();
  const titleMapping = {
    'all links': 'Connections - all',
    backlinks: 'Connections - backlinks',
    'forward links': 'Connections - links',
  };
  context.subscriptions.push(
    provider,
    treeView,
    ...instrumentTreeView(treeView, 'connections'),
    foam.graph.onDidUpdate(() => provider.refresh()),
    onDidChangeActiveTab(() => onActiveTabChanged()),
    provider.onDidChangeTreeData(() => {
      treeView.title =
        (titleMapping[provider.show.get()] || 'Connections') +
        ` (${provider.nValues})`;
    })
  );
}

export class ConnectionsTreeDataProvider extends BaseTreeProvider<vscode.TreeItem> {
  public show: ContextMemento<'all links' | 'backlinks' | 'forward links'>;
  public include: ContextMemento<'notes-only' | 'all'>;
  public target?: URI = undefined;
  public nValues = 0;
  private connectionItems: ResourceRangeTreeItem[] = [];

  constructor(
    private workspace: FoamWorkspace,
    private graph: FoamGraph,
    public state: vscode.Memento,
    registerCommands = true // for testing. don't love it, but will do for now
  ) {
    super();
    this.show = new ContextMemento<'all links' | 'backlinks' | 'forward links'>(
      this.state,
      `foam-vscode.views.connections.show`,
      'all links'
    );
    this.include = new ContextMemento<'notes-only' | 'all'>(
      this.state,
      `foam-vscode.views.connections.include`,
      'all'
    );
    if (!registerCommands) {
      return;
    }
    this.disposables.push(
      vscode.commands.registerCommand(
        `foam-vscode.views.connections.show:all-links`,
        () => {
          this.show.update('all links');
          this.refresh();
        }
      ),
      vscode.commands.registerCommand(
        `foam-vscode.views.connections.show:backlinks`,
        () => {
          this.show.update('backlinks');
          this.refresh();
        }
      ),
      vscode.commands.registerCommand(
        `foam-vscode.views.connections.show:forward-links`,
        () => {
          this.show.update('forward links');
          this.refresh();
        }
      ),
      vscode.commands.registerCommand(
        `foam-vscode.views.connections.include:notes-only`,
        () => {
          this.include.update('notes-only');
          this.refresh();
        }
      ),
      vscode.commands.registerCommand(
        `foam-vscode.views.connections.include:all`,
        () => {
          this.include.update('all');
          this.refresh();
        }
      )
    );
  }

  async refresh(): Promise<void> {
    const uri = this.target;

    const connectionItems =
      isNone(uri) || isNone(this.workspace.find(uri))
        ? []
        : await createConnectionItemsForResource(
            this.workspace,
            this.graph,
            uri,
            (connection: Connection) => {
              const isBacklink = connection.target
                .asPlain()
                .isEqual(this.target);

              if (this.include.get() === 'notes-only') {
                const otherEnd = isBacklink
                  ? connection.source
                  : connection.target;
                const other = this.workspace.find(otherEnd);
                if (other && other.type !== 'note') {
                  return false;
                }
              }

              return (
                this.show.get() === 'all links' ||
                (isBacklink && this.show.get() === 'backlinks') ||
                (!isBacklink && this.show.get() === 'forward links')
              );
            }
          );

    this.connectionItems = connectionItems;
    this.nValues = connectionItems.length;
    super.refresh();
  }

  async getChildren(item?: BacklinkPanelTreeItem): Promise<vscode.TreeItem[]> {
    if (item && item instanceof BaseTreeItem) {
      return item.getChildren();
    }

    const byResource = new Map<string, ResourceRangeTreeItem[]>();
    for (const item of this.connectionItems) {
      const connection = item.value as Connection;
      const isBacklink = connection.target.asPlain().isEqual(this.target);
      const uri = isBacklink ? connection.source : connection.target;
      const key = uri.toString();
      const group = byResource.get(key);
      if (group) {
        group.push(item);
      } else {
        byResource.set(key, [item]);
      }
    }

    const resourceItems = [];
    for (const [uriString, items] of byResource.entries()) {
      const uri = URI.parse(uriString, getWorkspaceDefaultScheme());
      const item = uri.isPlaceholder()
        ? new UriTreeItem(uri, {
            collapsibleState: vscode.TreeItemCollapsibleState.Expanded,
          })
        : new ResourceTreeItem(this.workspace.get(uri), this.workspace, {
            collapsibleState: vscode.TreeItemCollapsibleState.Expanded,
          });
      const children = items.sort((a, b) => {
        return (
          a.variant.localeCompare(b.variant) ||
          Range.compareTo(a.range, b.range)
        );
      });
      item.getChildren = () => Promise.resolve(children);
      item.description = `(${items.length}) ${item.description}`;
      // item.iconPath = children.every(c => c.variant === children[0].variant)
      //   ? children[0].iconPath
      //   : new vscode.ThemeIcon(
      //       'arrow-swap',
      //       new vscode.ThemeColor('charts.purple')
      //     );
      resourceItems.push(item);
    }
    resourceItems.sort((a, b) => a.label.localeCompare(b.label));
    return resourceItems;
  }
}

type BacklinkPanelTreeItem = ResourceTreeItem | ResourceRangeTreeItem;

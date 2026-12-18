import {
  NoteLinkDefinition,
  Resource,
  ResourceLink,
  ResourceParser,
} from '../model/note';
import { isNone, isSome } from '../utils';
import { Logger } from '../utils/log';
import { URI, percentDecode } from '../model/uri';
import { FoamWorkspace } from '../model/workspace';
import { IDisposable } from '../common/lifecycle';
import { ResourceProvider } from '../model/provider';
import { MarkdownLink } from './markdown-link';
import { IDataStore } from './datastore';
import { uniqBy } from 'lodash';

export class MarkdownResourceProvider implements ResourceProvider {
  private disposables: IDisposable[] = [];

  constructor(
    private readonly dataStore: IDataStore,
    private readonly parser: ResourceParser,
    public readonly noteExtensions: string[] = ['.md'],
    private readonly directoryMode: 'disabled' | 'resolve' = 'resolve'
  ) {}

  supports(uri: URI) {
    return this.noteExtensions.includes(uri.getExtension());
  }

  async readAsMarkdown(uri: URI): Promise<string | null> {
    let content = await this.dataStore.read(uri);
    if (isSome(content) && uri.fragment) {
      const resource = this.parser.parse(uri, content);
      const rows = content.split('\n');

      if (uri.fragment.startsWith('^')) {
        const blockId = uri.fragment.slice(1);
        const block = Resource.findBlock(resource, blockId);
        if (isSome(block)) {
          let range = block.range;
          if (block.type === 'heading') {
            const headingText = rows[block.range.start.line];
            const headingLabel = headingText
              .replace(/^#+\s*/, '')
              .replace(/\s\^[a-zA-Z0-9-]+$/, '');
            const section = Resource.findSection(resource, headingLabel);
            if (isSome(section)) {
              range = section.range;
              content = rows
                .slice(range.start.line, range.end.line)
                .join('\n')
                .replace(/\s\^[a-zA-Z0-9-]+$/gm, '');
            } else {
              content = rows[block.range.start.line].replace(
                /\s\^[a-zA-Z0-9-]+$/,
                ''
              );
            }
          } else {
            const sliced = rows
              .slice(range.start.line, range.end.line + 1)
              .join('\n');
            content = sliced.replace(/\s\^[a-zA-Z0-9-]+$/gm, '');
          }
        }
      } else {
        const section = Resource.findSection(resource, uri.fragment);
        if (isSome(section)) {
          content = rows
            .slice(section.range.start.line, section.range.end.line)
            .join('\n');
        }
      }
    }
    return content;
  }

  async fetch(uri: URI) {
    const content = await this.dataStore.read(uri);
    return isSome(content) ? this.parser.parse(uri, content) : null;
  }

  resolveLink(
    workspace: FoamWorkspace,
    resource: Resource,
    link: ResourceLink
  ) {
    let targetUri: URI | undefined;
    if (link.type === 'external') {
      const url =
        typeof link.definition === 'string'
          ? link.definition
          : ResourceLink.isResolvedReference(link)
            ? link.definition.url
            : link.rawText;
      return URI.parse(url, 'external');
    }
    const { target, section, blockId } = MarkdownLink.analyzeLink(link);
    switch (link.type) {
      case 'wikilink': {
        if (ResourceLink.isResolvedReference(link)) {
          const definedUri = resource.uri.resolve(link.definition.url);
          targetUri =
            workspace.find(definedUri, resource.uri)?.uri ??
            URI.placeholder(definedUri.path);
          if (definedUri.fragment) {
            targetUri = targetUri.with({ fragment: definedUri.fragment });
          }
        } else {
          targetUri =
            target === ''
              ? resource.uri
              : (workspace.find(target, resource.uri)?.uri ??
                this._resolveDirectoryByIdentifier(workspace, target)?.uri ??
                URI.placeholder(target));
          if (blockId) {
            targetUri = targetUri.with({ fragment: `^${blockId}` });
          } else if (section) {
            targetUri = targetUri.with({ fragment: section });
          }
        }
        break;
      }
      case 'link': {
        if (ResourceLink.isUnresolvedReference(link)) {
          targetUri = URI.placeholder(link.definition);
          break;
        }

        const targetPath = (
          ResourceLink.isResolvedReference(link) ? link.definition.url : target
        ).replace(/\/$/, '');

        let path: string;

        if (targetPath.startsWith('/')) {
          // Link targets are URLs, so `/My%20Note.md` points to `My Note.md`.
          const decodedPath = targetPath.includes('%23')
            ? targetPath
            : percentDecode(targetPath);
          const resolvedUri = workspace.resolveUri(targetPath, resource.uri);
          for (const candidate of new Set([decodedPath, targetPath])) {
            targetUri ??=
              workspace.find(candidate, resource.uri)?.uri ??
              workspace.roots
                .map(root =>
                  this._resolveAsDirectory(workspace, root.joinPath(candidate))
                )
                .find(Boolean)?.uri;
          }
          targetUri ??= URI.placeholder(resolvedUri.path);
        } else {
          path =
            targetPath.startsWith('./') || targetPath.startsWith('../')
              ? targetPath
              : './' + targetPath;
          const directResolvedUri = resource.uri.getDirectory().joinPath(path);
          targetUri =
            workspace.find(path, resource.uri)?.uri ??
            this._resolveAsDirectory(workspace, directResolvedUri)?.uri ??
            URI.placeholder(directResolvedUri.path);
        }

        if (section && !targetUri.isPlaceholder()) {
          targetUri = targetUri.with({ fragment: section });
        }
        break;
      }
    }
    return targetUri;
  }

  private _resolveAsDirectory(
    workspace: FoamWorkspace,
    resolvedDirUri: URI
  ): Resource | null {
    if (this.directoryMode !== 'resolve') return null;
    return workspace.findByDirectory(resolvedDirUri.path);
  }

  private _resolveDirectoryByIdentifier(
    workspace: FoamWorkspace,
    identifier: string
  ): Resource | null {
    if (this.directoryMode !== 'resolve') return null;
    return workspace.listByDirectoryIdentifier(identifier)[0] ?? null;
  }

  dispose() {
    this.disposables.forEach(d => d.dispose());
  }
}

export function createMarkdownReferences(
  workspace: FoamWorkspace,
  source: Resource | URI,
  includeExtension: boolean
): NoteLinkDefinition[] {
  const resource = source instanceof URI ? workspace.find(source) : source;
  if (!resource) {
    return [];
  }

  const definitions = resource.links
    .filter(link => ResourceLink.isReferenceStyleLink(link))
    .map(link => {
      if (link.type === 'external') {
        return null;
      }

      if (ResourceLink.isResolvedReference(link) && link.type !== 'wikilink') {
        return link.definition;
      }

      const targetUri = workspace.resolveLink(
        resource,
        link.type === 'wikilink' ? { ...link, definition: undefined } : link
      );
      const target = workspace.find(targetUri);
      const existingDefinition = ResourceLink.isResolvedReference(link)
        ? link.definition
        : null;
      if (isNone(target)) {
        Logger.warn(
          `Link ${targetUri.toString()} in ${resource.uri.toString()} is not valid.`
        );
        return existingDefinition;
      }
      if (target.type === 'placeholder') {
        return existingDefinition;
      }

      if (target.uri.isEqual(resource.uri) && targetUri.fragment) {
        return {
          label: link.rawText.substring(
            link.isEmbed ? 3 : 2,
            link.rawText.length - 2
          ),
          url: `#${targetUri.fragment}`,
          title: target.title,
        };
      }

      let relativeUri = target.uri.relativeTo(resource.uri.getDirectory());
      if (
        !includeExtension &&
        relativeUri.path.endsWith(workspace.defaultExtension)
      ) {
        relativeUri = relativeUri.changeExtension('*', '');
      }

      const segments = relativeUri.path.split('/');
      const basePath = segments.slice(0, -1).join('/');
      const linkName = segments[segments.length - 1];

      const encodedURL = encodeURIComponent(linkName).replace(/%20/g, ' ');

      let url = `${basePath ? basePath + '/' : ''}${encodedURL}`;

      if (targetUri.fragment) {
        url += `#${targetUri.fragment}`;
      }

      return {
        label: link.rawText.substring(
          link.isEmbed ? 3 : 2,
          link.rawText.length - 2
        ),
        url: url,
        title: target.title,
      };
    })
    .filter(isSome);
  return uniqBy(definitions, def => NoteLinkDefinition.format(def));
}

import { Resource, ResourceLink } from '@foam/core';
import { URI } from '@foam/core';
import { FoamWorkspace } from '@foam/core';
import { isNone } from '@foam/core';
import { MarkdownLink } from '@foam/core';
import { TextEdit } from '@foam/core';

/**
 * Leaves the link's text unchanged when it is external, already in
 * `targetFormat`, or points at a placeholder.
 */
export function convertLinkFormat(
  link: ResourceLink,
  targetFormat: 'wikilink' | 'link',
  workspace: FoamWorkspace,
  note: Resource | URI
): TextEdit {
  const resource = note instanceof URI ? workspace.find(note) : note;
  if (link.type === 'external') {
    return { newText: link.rawText, range: link.range };
  }
  if (isNone(resource)) {
    throw new Error(
      `Unexpected state: note "${note.toString()}" is not in the workspace`
    );
  }
  const targetUri = workspace.resolveLink(resource, link);
  if (link.type === targetFormat || targetUri.scheme === 'placeholder') {
    return {
      newText: link.rawText,
      range: link.range,
    };
  }

  const analyzed = MarkdownLink.analyzeLink(link);
  const { section } = analyzed;
  let { target, alias } = analyzed;
  const sectionDivider = section ? '#' : '';

  if (isNone(targetUri)) {
    throw new Error(
      `Unexpected state: link to: "${link.rawText}" is not resolvable`
    );
  }

  const targetRes = workspace.find(targetUri)!;
  const relativeUri = targetRes.uri.relativeTo(resource.uri.getDirectory());

  if (targetFormat === 'wikilink') {
    return MarkdownLink.createUpdateLinkEdit(link, {
      target: workspace.getIdentifier(relativeUri),
      type: 'wikilink',
    });
  }

  if (targetFormat === 'link') {
    if (alias === '') {
      if (relativeUri.getBasename() === resource.uri.getBasename()) {
        target = '';
      }
      alias = `${target}${sectionDivider}${section}`;
    }

    const isEmbed = targetRes.type === 'image' ? link.isEmbed : false;

    return MarkdownLink.createUpdateLinkEdit(link, {
      alias: alias,
      target: relativeUri.path,
      isEmbed: isEmbed,
      type: 'link',
    });
  }
  throw new Error(
    `Unexpected state: targetFormat: ${targetFormat} is not supported`
  );
}

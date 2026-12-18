import { rgb, hsl } from 'd3-color';
import type { RGBColor } from 'd3-color';
import type { GraphModelNode, ResolvedStyle } from './types';
import type { GroupRule } from '../protocol';
import { resolveGroupColor } from './groups';

export function getNodeTypeColor(type: string, style: ResolvedStyle): string {
  return style.node[type] ?? style.node['note'];
}

export function hashString(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = (hash << 5) - hash + char;
  }
  return Math.abs(hash);
}

export function hashToHSL(hash: number): string {
  const hue = hash % 360;
  const saturation = 50 + (hash % 20);
  const lightness = 50 + ((hash >> 8) % 20);
  return `hsl(${hue}, ${saturation}%, ${lightness}%)`;
}

export function getDirectoryColor(nodeId: string): string {
  let currentPath = nodeId;
  const lastSegment = currentPath.split('/').pop();
  if (lastSegment?.includes('.')) {
    currentPath = currentPath.substring(0, currentPath.lastIndexOf('/'));
  }
  if (currentPath.length > 0 && !currentPath.endsWith('/')) {
    currentPath += '/';
  }
  return hashToHSL(hashString(currentPath));
}

export function getTypeColor(type: string, style: ResolvedStyle): string {
  if (style.node[type] !== undefined) {
    return style.node[type];
  }
  return hashToHSL(hashString(type));
}

export function getNodeFillAndBorder(
  nodeInfo: GraphModelNode,
  state: 'regular' | 'highlighted' | 'lessened',
  style: ResolvedStyle,
  colorMode: 'none' | 'directory' | 'type',
  groups: GroupRule[] = []
): { fill: RGBColor; border: RGBColor } {
  let baseColor: string;

  if (nodeInfo.properties.color) {
    baseColor = nodeInfo.properties.color as string;
  } else if (colorMode === 'none') {
    baseColor = style.node['note'];
  } else if (colorMode === 'directory' && nodeInfo.type === 'folder') {
    // the trailing slash keeps a dotted folder name from reading as a file
    baseColor = getDirectoryColor(nodeInfo.id.slice('folder:'.length) + '/');
  } else if (
    colorMode === 'directory' &&
    !['placeholder', 'tag'].includes(nodeInfo.type)
  ) {
    baseColor = getDirectoryColor(nodeInfo.id);
  } else {
    baseColor = getTypeColor(nodeInfo.type, style);
  }

  const groupColor = resolveGroupColor(nodeInfo, groups);
  if (groupColor) baseColor = groupColor;

  const typeFill = rgb(baseColor);

  switch (state) {
    case 'regular':
      return { fill: typeFill, border: typeFill };
    case 'lessened': {
      const transparent = typeFill.copy({ opacity: 0.05 }) as RGBColor;
      return { fill: transparent, border: transparent };
    }
    case 'highlighted': {
      const highlight = rgb(style.highlightedForeground);
      return { fill: highlight, border: highlight };
    }
  }
}

export function getNodeLabelColor(
  fill: RGBColor,
  state: 'regular' | 'highlighted' | 'lessened',
  opacity: number,
  style: ResolvedStyle
): RGBColor {
  if (state === 'highlighted')
    return rgb(style.lineColor).copy({ opacity }) as RGBColor;
  return fill.copy({ opacity }) as RGBColor;
}

export function getLinkColor(
  linkState: 'regular' | 'highlighted' | 'lessened',
  sourceType: string,
  targetType: string,
  style: ResolvedStyle
): string {
  switch (linkState) {
    case 'regular':
      if (sourceType === 'tag' && targetType === 'tag') {
        return hsl(getNodeTypeColor('tag', style))
          .copy({ opacity: 0.4 })
          .toString();
      }
      return hsl(style.lineColor).copy({ opacity: 0.4 }).toString();
    case 'highlighted':
      return style.highlightedForeground;
    case 'lessened':
      return hsl(style.lineColor).copy({ opacity: 0.05 }).toString();
  }
}

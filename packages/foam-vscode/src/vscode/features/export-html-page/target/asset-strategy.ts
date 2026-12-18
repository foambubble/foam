import {
  AssetResolution,
  AssetStrategy,
  ExportContext,
  Resource,
} from '@foam/core';

export const htmlPageAssetStrategy: AssetStrategy = {
  resolve(_asset: Resource, _context: ExportContext): AssetResolution {
    return { kind: 'inline' };
  },
};

import { Resource } from '../model/note';
import { isWithinPath } from '../utils/path';
import { ExportAssetContext, ExportAssetMatcher } from './types';

const includeAssetsInWorkspace = (): ExportAssetMatcher => {
  return () => true;
};

const includeAssetsInContentRoot = (): ExportAssetMatcher => {
  return (resource: Resource, context: ExportAssetContext) => {
    if (!context.contentRoot) {
      return true;
    }

    return isWithinPath(resource.uri.asPlain(), context.contentRoot);
  };
};

/**
 * Factories for `ExportConfig.includeAsset`: `workspace()` includes every
 * linked asset, `content()` those within `contentRoot`, or every one when it
 * is unset.
 */
export const exportAssets = {
  workspace: includeAssetsInWorkspace,
  content: includeAssetsInContentRoot,
};

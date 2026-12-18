import { exportAssets } from './asset-filters';
import { ExportAssetMatcher, ExportConfig } from './types';

export const getIncludeAssetMatcher = (
  config: ExportConfig
): ExportAssetMatcher => {
  return config.includeAsset ?? exportAssets.workspace();
};

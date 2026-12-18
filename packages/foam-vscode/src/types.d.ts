import { ExtensionContext } from 'vscode';
import markdownit from 'markdown-it';
import { Foam } from './core/model/foam';

/**
 * What a feature may contribute at activation. The `extendMarkdownIt`s of all
 * features are composed in order into the extension's `extendMarkdownIt`
 * export. `telemetry` entries, already bucketed, join the `workspace-stats`
 * event; on a key collision the later feature wins.
 */
export interface FoamFeatureResult {
  extendMarkdownIt?: (md: markdownit) => markdownit;
  telemetry?: Record<string, string>;
}

export type FoamFeature = (
  context: ExtensionContext,
  foamPromise: Promise<Foam>
) => Promise<FoamFeatureResult | void> | FoamFeatureResult | void;

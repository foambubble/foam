import { TelemetryReporter } from '@vscode/extension-telemetry';
import { Disposable, TreeView, workspace } from 'vscode';
import {
  IDisposable,
  Logger,
  TELEMETRY_CONNECTION_STRING,
  bucketNoteCount,
} from '@foam/core';

const EVENT_PREFIX = 'vscode.';

export interface TelemetryServiceOptions {
  /** Version of the foam-vscode extension (from its `package.json`). */
  foamVersion: string;
  /** Version of `@foam/core` (from its `package.json`). */
  coreVersion: string;
}

/**
 * Sends every event prefixed `vscode.`, carrying `foam.component`,
 * `foam.version` and `foam.coreVersion` besides the library's own `common.*`
 * properties (listed in `docs/user/tools/telemetry.md`).
 */
export class TelemetryService implements IDisposable {
  private reporter: TelemetryReporter;
  private sessionWithCommandFired = false;
  private sessionWithNoteFired = false;
  private panelVisibleFired = new Set<string>();
  private panelInteractionFired = new Set<string>();

  constructor(opts: TelemetryServiceOptions) {
    this.reporter = new TelemetryReporter(
      TELEMETRY_CONNECTION_STRING,
      undefined,
      undefined,
      undefined,
      {
        commonProperties: {
          'foam.component': 'vscode',
          'foam.version': opts.foamVersion,
          'foam.coreVersion': opts.coreVersion,
        },
      }
    );
  }

  trackEvent(name: string, properties?: Record<string, string>): void {
    const fullName = EVENT_PREFIX + name;
    Logger.debug(
      `[telemetry] ${fullName}${properties ? ' ' + JSON.stringify(properties) : ''}`
    );
    this.reporter.sendTelemetryEvent(fullName, properties);
  }

  trackError(
    context: string,
    error: unknown,
    properties?: Record<string, string>
  ): void {
    const errorType =
      error instanceof Error ? error.constructor.name : 'UnknownError';
    const fullName = EVENT_PREFIX + 'error';
    Logger.debug(`[telemetry] ${fullName} in ${context}: ${errorType}`);
    this.reporter.sendTelemetryErrorEvent(fullName, {
      context,
      errorType,
      ...properties,
    });
  }

  trackSession(): void {
    this.trackEvent('session-started');
  }

  /** The first call also sends `session-with-command`. */
  trackCommand(command: string): void {
    if (!this.sessionWithCommandFired) {
      this.trackEvent('session-with-command');
      this.sessionWithCommandFired = true;
    }
    this.trackEvent('command', { command });
  }

  /** Sends `session-with-note` on the first call only. */
  trackNoteOpened(): void {
    if (this.sessionWithNoteFired) return;
    this.trackEvent('session-with-note');
    this.sessionWithNoteFired = true;
  }

  /** Sends `panel-visible` on the first call per panel only. */
  trackPanelVisible(panel: string): void {
    if (this.panelVisibleFired.has(panel)) return;
    this.panelVisibleFired.add(panel);
    this.trackEvent('panel-visible', { panel });
  }

  /** Sends `panel-interaction` on the first call per panel only. */
  trackPanelInteraction(panel: string): void {
    if (this.panelInteractionFired.has(panel)) return;
    this.panelInteractionFired.add(panel);
    this.trackEvent('panel-interaction', { panel });
  }

  /** Sends selected enum and boolean settings, never free-text ones. */
  trackConfigSnapshot(): void {
    const cfg = workspace.getConfiguration('foam');

    const properties: Record<string, string> = {
      'graph.onStartup': String(cfg.get('graph.onStartup', false)),
      'graph.navigateToPreview': String(
        cfg.get('graph.navigateToPreview', false)
      ),
      'graph.viewsConfigured': String(
        cfg.get<unknown[]>('graph.views', []).length
      ),
      'links.hover.enable': String(cfg.get('links.hover.enable', true)),
      'links.sync.enable': String(cfg.get('links.sync.enable', false)),
      'completion.linkFormat': cfg.get('completion.linkFormat', 'wikilink'),
      'completion.useAlias': String(cfg.get('completion.useAlias', false)),
      'files.defaultNoteExtension': bucketNoteExtension(
        cfg.get('files.defaultNoteExtension', 'md')
      ),
      'experimental.enabled': String(cfg.get('experimental', false)),
      'edit.linkReferenceDefinitions': cfg.get(
        'edit.linkReferenceDefinitions',
        'off'
      ),
    };

    this.trackEvent('config-snapshot', properties);
  }

  /** The counts are sent bucketed; `extras` is sent as given. */
  trackWorkspaceStats(
    noteCount: number,
    attachmentCount: number,
    extras: Record<string, string> = {}
  ): void {
    this.trackEvent('workspace-stats', {
      noteCount: bucketNoteCount(noteCount),
      attachmentCount: bucketNoteCount(attachmentCount),
      ...extras,
    });
  }

  async dispose(): Promise<void> {
    await this.reporter.dispose();
  }
}

const KNOWN_NOTE_EXTENSIONS = new Set([
  'md',
  'markdown',
  'mdx',
  'mdown',
  'mkd',
  'mkdn',
  'txt',
  'text',
  'rst',
  'org',
  'adoc',
  'asciidoc',
  'ipynb',
  'qmd',
  'rmd',
]);

function bucketNoteExtension(raw: string): string {
  const normalized = raw.trim().toLowerCase().replace(/^\./, '');
  return KNOWN_NOTE_EXTENSIONS.has(normalized) ? normalized : 'other';
}

let _telemetry: TelemetryService | null = null;

export function initTelemetry(opts: TelemetryServiceOptions): TelemetryService {
  _telemetry = new TelemetryService(opts);
  return _telemetry;
}

export function getTelemetry(): TelemetryService | null {
  return _telemetry;
}

/**
 * Reports `treeView`'s visibility and selection as `panelId`. The caller owns
 * the returned disposables. Events are dropped while telemetry is
 * uninitialized.
 */
export function instrumentTreeView<T>(
  treeView: TreeView<T>,
  panelId: string
): Disposable[] {
  return [
    treeView.onDidChangeVisibility(e => {
      if (e.visible) getTelemetry()?.trackPanelVisible(panelId);
    }),
    treeView.onDidChangeSelection(() =>
      getTelemetry()?.trackPanelInteraction(panelId)
    ),
  ];
}

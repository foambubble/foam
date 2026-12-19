import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import {
  Foam,
  ITelemetryReporter,
  NoopTelemetryReporter,
  QueryStore,
  URI,
  bucketNoteCount,
} from '@foam/core';
import pkg from '../package.json';
import { withToolErrorHandling } from './errors';
import { withToolTelemetry } from './telemetry';
import { registerResourceTools } from './tools/resources';
import { registerGraphTools } from './tools/graph';
import { registerQueryTools } from './tools/queries';
import { registerTagTools } from './tools/tags';
import { registerSearchTools } from './tools/search';
import { registerStructureTools } from './tools/structure';

/**
 * Has the same signature as {@link McpServer.registerTool}, but every handler
 * is wrapped with error handling and telemetry.
 */
export type ToolRegistrar = McpServer['registerTool'];

/**
 * `'read'` exposes only read tools; `'read-write'` additionally registers
 * write tools (create/update/delete/move resource and add/remove/rename tags).
 */
export type FoamMcpServerMode = 'read' | 'read-write';

export interface FoamMcpServerOptions {
  /** Already-bootstrapped Foam instance. */
  foam: Foam;
  /** Workspace root used to resolve relative URIs at the wire boundary. */
  rootUri: URI;
  mode: FoamMcpServerMode;
  queryStore: QueryStore;
  /**
   * Reporter receiving `mcp.*` events. Defaults to a noop.
   *
   * Construct it with `component: 'mcp'`, even if the host also emits
   * `cli.*` / `vscode.*` from a sibling reporter.
   */
  telemetry?: ITelemetryReporter;
}

const MAX_CLIENT_NAME_LENGTH = 32;

const READ_ONLY_INSTRUCTIONS =
  'This Foam MCP server is running in read-only mode. ' +
  'Write tools (create_resource, update_resource, delete_resource, ' +
  'move_resource, add_tags, remove_tags, rename_tag) are not available. ' +
  'Call get_workspace_info to confirm the mode programmatically (read_only=true).';

/**
 * Construct, then `connect(transport)` to start listening.
 */
export class FoamMcpServer {
  private readonly mcp: McpServer;
  private readonly telemetry: ITelemetryReporter;
  private readonly foam: Foam;
  private readonly mode: FoamMcpServerMode;
  private sessionWithToolFired = false;

  constructor(opts: FoamMcpServerOptions) {
    const readOnly = opts.mode === 'read';
    this.mcp = new McpServer(
      { name: pkg.name, version: pkg.version },
      {
        capabilities: { tools: {} },
        instructions: readOnly ? READ_ONLY_INSTRUCTIONS : undefined,
      }
    );

    this.telemetry = opts.telemetry ?? NoopTelemetryReporter;
    this.foam = opts.foam;
    this.mode = opts.mode;

    const { foam, rootUri } = opts;
    const dataStore = foam.services.dataStore;
    const register = this.makeRegisterTool();

    registerStructureTools(register, foam, rootUri);
    registerGraphTools(register, foam, rootUri, { readOnly });
    registerSearchTools(register, foam, rootUri);
    registerQueryTools(register, foam, opts.queryStore, rootUri);

    registerResourceTools(register, foam, dataStore, rootUri, { readOnly });
    registerTagTools(register, foam, dataStore, rootUri, { readOnly });

    // The MCP SDK fires `oninitialized` once the client has sent its
    // `initialized` notification — only then does `getClientVersion()` have
    // the client's name/version.
    this.mcp.server.oninitialized = () => this.fireSessionStarted();
  }

  private makeRegisterTool(): ToolRegistrar {
    const onToolInvoked = () => {
      if (!this.sessionWithToolFired) {
        this.sessionWithToolFired = true;
        this.telemetry.trackEvent('mcp.session-with-tool');
      }
    };
    // Cast back to the SDK's overloaded `registerTool` signature: the per-tool
    // zod-shape inference at the call site survives because we don't
    // constrain the handler shape here.
    const fn = (
      name: string,
      config: Parameters<ToolRegistrar>[1],
      handler: any
    ): ReturnType<ToolRegistrar> => {
      const wrapped = withToolTelemetry(
        this.telemetry,
        name,
        onToolInvoked,
        withToolErrorHandling(handler)
      );
      return (this.mcp.registerTool as any)(name, config, wrapped);
    };
    return fn as ToolRegistrar;
  }

  private fireSessionStarted(): void {
    const resources = this.foam.workspace.list();
    const noteCount = resources.filter(r => r.type === 'note').length;
    const attachmentCount = resources.filter(
      r => r.type === 'image' || r.type === 'attachment'
    ).length;
    const properties: Record<string, string> = {
      mode: this.mode,
      noteCount: bucketNoteCount(noteCount),
      attachmentCount: bucketNoteCount(attachmentCount),
    };
    const clientImpl = this.mcp.server.getClientVersion();
    if (clientImpl?.name) {
      properties.client = clientImpl.name.slice(0, MAX_CLIENT_NAME_LENGTH);
    }
    this.telemetry.trackEvent('mcp.session-started', properties);
  }

  get server() {
    return this.mcp.server;
  }

  async connect(transport: Transport): Promise<void> {
    await this.mcp.connect(transport);
  }

  async close(): Promise<void> {
    await this.mcp.close();
  }
}

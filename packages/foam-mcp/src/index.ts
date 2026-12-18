export { FoamMcpServer } from './server';
export type { FoamMcpServerOptions } from './server';

export { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
export type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
export {
  parseUriInput,
  uriToOutputString,
  serializeNoteItem,
  serializeNoteSummary,
  serializeLinkEntry,
  serializePlaceholderItem,
  serializeNoteDetail,
  serializeOutlineResult,
  serializeSearchMatch,
  serializeTraversalResult,
} from './serializers';
export type {
  JsonNoteItem,
  JsonNoteSummary,
  JsonLinkEntry,
  JsonPlaceholderItem,
  JsonNoteDetail,
  JsonOutlineResult,
  JsonSearchMatch,
  JsonTraversalResult,
} from './serializers';
export { mapErrorToToolResult } from './errors';

/**
 * Functionality that executes user-supplied JavaScript, which depends on
 * Node's `vm` module: import `@foam/core/scripting` only in Node-based hosts.
 */

export { TemplateLoader } from '../templates/template-loader';
export { resolveDailyNote } from '../templates/daily-note-resolver';
export type { ResolveDailyNoteOptions } from '../templates/daily-note-resolver';
export { noteCreate } from '../commands/note-create';
export type { NoteCreateResult } from '../commands/note-create';
export { renderJsQuery } from '../query/js';
export type { RenderJsQueryOptions } from '../query/js';

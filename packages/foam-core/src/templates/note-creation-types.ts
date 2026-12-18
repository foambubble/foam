import { Location } from '../model/location';
import { ResourceLink } from '../model/note';
import { Foam } from '../model/foam';
import { Resolver } from './variable-resolver';
import { URI } from '../model/uri';

export type NoteCreationTrigger =
  | {
      type: 'command';
      command: string;
      params?: Record<string, any>;
    }
  | {
      type: 'placeholder';
      sourceNote: {
        uri: string;
        title: string;
        location: Location<ResourceLink>;
      };
    };

export type Template =
  | { type: 'markdown'; content: string; metadata: Map<string, string> }
  | {
      type: 'javascript';
      createNote: (context: TemplateContext) => Promise<JSTemplateResult>;
    };

export interface TemplateContext {
  trigger: NoteCreationTrigger;
  resolver: Resolver;
  foam: Foam;
  /** Date used by the resolver for the FOAM_DATE_* variables */
  foamDate: Date;
}

export interface NoteCreationResult {
  filepath: URI;
  content: string;
}

/**
 * A processed template with no target: the note opens in an unsaved editor
 * instead of being written to a file. Only produced for markdown templates
 * that define no `filepath`, and only when the client can open unsaved
 * editors (see `ProcessTemplateOptions.canOpenUnsaved`).
 */
export interface UnsavedNoteResult {
  unsaved: true;
  content: string;
  /**
   * Where the note would be saved, named after the title, when a title is
   * known (the template uses a title variable, or one was given). Relative
   * paths are resolved like a template `filepath`. Absent otherwise.
   */
  suggestedFilepath?: URI;
}

export type ProcessedTemplate = NoteCreationResult | UnsavedNoteResult;

/**
 * What a JavaScript template returns. A string `filepath` is turned into a
 * URI: an absolute path is resolved against the workspace, any other is kept
 * relative.
 */
export interface JSTemplateResult {
  filepath: string | URI;
  content: string;
}

export type CreateNoteFunction = (
  context: TemplateContext
) => Promise<JSTemplateResult> | JSTemplateResult;

export function isCommandTrigger(
  trigger: NoteCreationTrigger
): trigger is NoteCreationTrigger & { type: 'command' } {
  return trigger.type === 'command';
}

export function isPlaceholderTrigger(
  trigger: NoteCreationTrigger
): trigger is NoteCreationTrigger & { type: 'placeholder' } {
  return trigger.type === 'placeholder';
}

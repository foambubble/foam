import { FoamError } from '../common/errors';
import { Foam } from '../model/foam';
import { URI, asAbsoluteUri } from '../model/uri';
import { NoteCreationEngine } from '../templates/note-creation-engine';
import {
  NoteCreationTrigger,
  Template,
} from '../templates/note-creation-types';
import { Resolver } from '../templates/variable-resolver';
import { isWithinPath } from '../utils/path';

export const DEFAULT_NEW_NOTE_TEXT = '# ${FOAM_TITLE}\n\n${FOAM_SELECTED_TEXT}';

const DEFAULT_NEW_NOTE_FILEPATH = '${FOAM_TITLE_SAFE}.md';

function builtInTemplate(hasTarget: boolean): Template {
  const frontmatter = hasTarget
    ? ''
    : `---\nfoam_template:\n  filepath: '${DEFAULT_NEW_NOTE_FILEPATH}'\n---\n`;
  return {
    type: 'markdown',
    content: frontmatter + DEFAULT_NEW_NOTE_TEXT,
    metadata: new Map(),
  };
}

export interface NoteCreationHooks {
  /**
   * Return `undefined` to use {@link DEFAULT_NEW_NOTE_TEXT}.
   */
  loadTemplate: () => Promise<Template | undefined>;
  fileExists: (uri: URI) => Promise<boolean>;
  /**
   * Called when a file already exists at the target. Return a new target
   * to retry with (it goes through the same checks, even when it equals
   * `uri`), or `undefined` to stop with an `exists` outcome. `intent` says
   * what the target is for:
   * - `'write'`: the note is written there next. Deleting the file for an
   *   overwrite belongs here.
   * - `'open-unsaved'`: the note opens unsaved and nothing is written until
   *   the user saves, so the file must not be deleted. Return `'keep'` to
   *   keep it as the target, to be replaced on save.
   */
  onFileExists: (
    uri: URI,
    intent: NoteTargetIntent
  ) => Promise<URI | 'keep' | undefined>;
  /**
   * Called when the target is relative. Return an absolute target, or
   * `undefined` to stop with a `cancelled` outcome. Defaults to resolving
   * against the workspace roots.
   */
  onRelativePath?: (uri: URI) => Promise<URI | undefined>;
  writeNote: (uri: URI, content: string) => Promise<void>;
  /** Runs once the note is written. */
  onDidCreate?: (uri: URI) => Promise<void>;
  /**
   * Opens the note as an unsaved editor instead of writing a file. Providing
   * it declares the capability: a markdown template with no `filepath` and
   * no `fallbackFilepath` then opens unsaved. `uri`
   * is where saving it should go — named after the title when one is known,
   * and already resolved and checked like a file target (a file may exist
   * there when `onFileExists` returned `'keep'`) — or `undefined`
   * when the user names it on save. Without the hook, a filename is derived
   * from the title. The built-in template declares a `filepath`,
   * so it always creates a file. `onDidCreate` does not run: nothing exists
   * until the user saves.
   */
  openUnsaved?: (content: string, uri: URI | undefined) => Promise<void>;
}

export type NoteTargetIntent = 'write' | 'open-unsaved';

export interface NoteCreationRequest {
  foam: Foam;
  trigger: NoteCreationTrigger;
  /** Resolver with all variables pre-configured (title, date, selection...). */
  resolver: Resolver;
  /**
   * Target to use when the template (markdown or the default text) does not
   * define a `filepath`. Goes through the same resolution and checks as a
   * template-derived target: a relative URI is passed to `onRelativePath`,
   * an absolute one is used as is. Ignored for JavaScript templates, which
   * must return their own.
   */
  fallbackFilepath?: URI;
  /**
   * Whether the note may be created outside the workspace roots. Defaults to
   * `false`.
   */
  isTrusted?: boolean;
}

export type NoteCreationOutcome =
  | { status: 'created'; uri: URI }
  /** A file exists at `uri` and `onFileExists` chose to stop. */
  | { status: 'exists'; uri: URI }
  /** `onRelativePath` chose to stop; nothing was written. */
  | { status: 'cancelled' }
  /**
   * The note opened as an unsaved editor via `openUnsaved`; no file exists.
   * `uri` is where saving it goes, when a title named it.
   */
  | { status: 'opened-unsaved'; uri: URI | undefined };

export function isNoteTargetAllowed(
  target: URI,
  roots: URI[],
  isTrusted: boolean
): boolean {
  return isTrusted || roots.some(root => isWithinPath(target, root));
}

/**
 * Expected situations (target exists, user cancelled) are reported through
 * the outcome. A target outside the workspace throws
 * `FoamError('invalid_input')`; template loading and execution errors
 * propagate as they are.
 */
export async function createNote(
  request: NoteCreationRequest,
  hooks: NoteCreationHooks
): Promise<NoteCreationOutcome> {
  const { foam, trigger, resolver, fallbackFilepath } = request;
  const isTrusted = request.isTrusted ?? false;
  const roots = foam.workspace.roots;

  const template: Template =
    (await hooks.loadTemplate()) ??
    builtInTemplate(fallbackFilepath !== undefined);

  const result = await new NoteCreationEngine(foam).processTemplate(
    trigger,
    template,
    resolver,
    {
      defaultFilepath: fallbackFilepath,
      canOpenUnsaved: hooks.openUnsaved !== undefined,
    }
  );

  const onRelativePath =
    hooks.onRelativePath ?? (async (uri: URI) => asAbsoluteUri(uri, roots));

  const resolveInWorkspace = (uri: URI): URI => {
    const resolved = asAbsoluteUri(uri, roots);
    if (!isNoteTargetAllowed(resolved, roots, isTrusted)) {
      throw new FoamError(
        'invalid_input',
        `Cannot create a note outside the workspace: ${resolved.toFsPath()}`,
        { uri: resolved.toFsPath() }
      );
    }
    return resolved;
  };

  const resolveTarget = async (
    candidate: URI,
    intent: NoteTargetIntent
  ): Promise<{ target: URI } | { stopped: NoteCreationOutcome }> => {
    for (;;) {
      while (!candidate.isAbsolute()) {
        const next = await onRelativePath(candidate);
        if (next === undefined) {
          return { stopped: { status: 'cancelled' } };
        }
        candidate = next;
      }
      const target = resolveInWorkspace(candidate);
      if (!(await hooks.fileExists(target))) {
        return { target };
      }
      const next = await hooks.onFileExists(target, intent);
      if (next === undefined) {
        return { stopped: { status: 'exists', uri: target } };
      }
      if (next === 'keep') {
        if (intent === 'open-unsaved') {
          return { target };
        }
        throw new Error(
          "onFileExists can only 'keep' a target for an unsaved note"
        );
      }
      candidate = next;
    }
  };

  if ('unsaved' in result) {
    const { openUnsaved } = hooks;
    if (!openUnsaved) {
      throw new Error('An unsaved note needs the openUnsaved hook');
    }
    let uri: URI | undefined;
    if (result.suggestedFilepath) {
      const resolved = await resolveTarget(
        result.suggestedFilepath,
        'open-unsaved'
      );
      if ('stopped' in resolved) {
        return resolved.stopped;
      }
      uri = resolved.target;
    }
    await openUnsaved(result.content, uri);
    return { status: 'opened-unsaved', uri };
  }

  const resolved = await resolveTarget(result.filepath, 'write');
  if ('stopped' in resolved) {
    return resolved.stopped;
  }
  const { target } = resolved;

  await hooks.writeNote(target, result.content);
  await hooks.onDidCreate?.(target);
  return { status: 'created', uri: target };
}

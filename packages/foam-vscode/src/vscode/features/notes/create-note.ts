import { workspace, commands, WorkspaceEdit, ExtensionContext } from 'vscode';
import { URI } from '@foam/core';
import {
  askUserForTemplate,
  getDefaultTemplateUri,
} from '../../../vscode/services/template-service';
import { NoteFactory } from '../../../vscode/services/note-factory';
import { TriggerFactory } from '@foam/core';
import { TemplateLoader } from '@foam/core/scripting';
import { Template } from '@foam/core';
import { Resolver } from '@foam/core';
import { VsCodeVariableProvider } from '../../../vscode/services/vscode-variable-provider';
import {
  asAbsoluteWorkspaceUri,
  fileExists,
  readFile,
} from '../../services/editor';
import { getFoamVsCodeConfig } from '../../../vscode/config';
import { CommandDescriptor } from '../../utils/commands';
import { Foam } from '@foam/core';
import { Location } from '@foam/core';
import { MarkdownLink } from '@foam/core';
import { ResourceLink } from '@foam/core';
import { toVsCodeRange, toVsCodeUri } from '../../utils/vsc-utils';
import { Logger } from '@foam/core';
import { getTelemetry } from '../../services/telemetry';

export default async function activate(
  context: ExtensionContext,
  foamPromise: Promise<Foam>
) {
  const foam = await foamPromise;
  context.subscriptions.push(
    commands.registerCommand(CREATE_NOTE_COMMAND.command, args => {
      getTelemetry()?.trackCommand(CREATE_NOTE_COMMAND.command);
      return createNote(args, foam);
    })
  );
}

interface CreateNoteArgs {
  /**
   * A relative path is resolved per `onRelativeNotePath`. An absolute one is
   * resolved as a link is when there is a `sourceLink`; otherwise it is taken
   * as is under a workspace root, else as relative to the root its first
   * segment names.
   */
  notePath?: string | URI;
  templatePath?: string | URI;
  /** Takes precedence over `templatePath`. */
  askForTemplate?: boolean;
  /** Used only when there is no template. */
  text?: string;
  variables?: { [key: string]: string };
  /** Resolves `FOAM_DATE_*`; a string is read as a local `YYYY-MM-DD` date. */
  date?: string | Date;
  /** The `FOAM_TITLE` variable. */
  title?: string;
  /** A link to the new note, rewritten to the note's identifier if that differs. */
  sourceLink?: Location<ResourceLink>;
  onFileExists?: 'overwrite' | 'open' | 'ask' | 'cancel';
  onRelativeNotePath?:
    'resolve-from-root' | 'resolve-from-current-dir' | 'ask' | 'cancel';
}

function forceLocalDate(dateString: string): Date {
  const dateOnly = dateString.split('T')[0];
  // A date-only ISO string parses as UTC midnight; with a time, as local.
  return new Date(dateOnly + 'T12:00:00');
}

export async function createNote(args: CreateNoteArgs, foam: Foam) {
  args = args ?? {};
  const foamDate =
    typeof args.date === 'string'
      ? forceLocalDate(args.date)
      : args.date instanceof Date
        ? args.date
        : new Date();

  const trigger = args.sourceLink
    ? TriggerFactory.createPlaceholderTrigger(
        args.sourceLink.uri,
        foam.workspace.find(new URI(args.sourceLink.uri))?.title || 'Unknown',
        args.sourceLink
      )
    : TriggerFactory.createCommandTrigger('foam-vscode.create-note');

  let templateUri: URI | undefined;
  if (args.askForTemplate) {
    const selectedTemplate = await askUserForTemplate();
    if (selectedTemplate) {
      templateUri = selectedTemplate;
    } else {
      return;
    }
  } else {
    templateUri = args.templatePath
      ? asAbsoluteWorkspaceUri(args.templatePath)
      : await getDefaultTemplateUri();
  }

  const templateLoader = new TemplateLoader(
    async uri => (await readFile(uri)) ?? '',
    workspace.isTrusted
  );
  let template: Template | undefined;

  try {
    if (!templateUri) {
      template = args.text
        ? { type: 'markdown', metadata: new Map(), content: args.text }
        : undefined;
    } else if (await fileExists(templateUri)) {
      template = await templateLoader.loadTemplate(templateUri);
    } else {
      throw new Error(`Template file not found: ${templateUri}`);
    }
  } catch (error) {
    throw new Error(
      `Failed to load template (${templateUri}): ${error instanceof Error ? error.message : String(error)}`
    );
  }

  const notePathUri =
    typeof args.notePath === 'string'
      ? foam.workspace.roots[0].forPath(args.notePath)
      : undefined;
  const fallbackFilepath =
    args.notePath === undefined
      ? undefined
      : typeof args.notePath !== 'string'
        ? args.notePath
        : !notePathUri!.isAbsolute()
          ? notePathUri
          : args.sourceLink
            ? foam.workspace.resolveUri(args.notePath)
            : foam.workspace.resolveNoteUri(args.notePath);

  const locale = getFoamVsCodeConfig<string>('dateLocale', 'default');
  const resolver = new Resolver(
    new Map(Object.entries(args.variables ?? {})),
    foamDate,
    args.title,
    locale,
    new VsCodeVariableProvider()
  );

  if (Logger.getLevel() === 'debug') {
    Logger.debug(`[createNote] args: ${JSON.stringify(args, null, 2)}`);
    Logger.debug(`[createNote] template: ${JSON.stringify(template, null, 2)}`);
    Logger.debug(`[createNote] resolver: ${JSON.stringify(resolver, null, 2)}`);
    Logger.debug(
      `[createNote] foamDate: ${foamDate.toISOString()} (timezone offset: ${foamDate.getTimezoneOffset()})`
    );
  }

  const createdNote = await NoteFactory.createNote(foam, {
    trigger,
    resolver,
    loadTemplate: async () => template,
    fallbackFilepath,
    onFileExists: args.onFileExists,
    onRelativePath: args.onRelativeNotePath,
  });

  if (args.sourceLink && createdNote.uri) {
    const identifier = foam.workspace.getIdentifier(createdNote.uri);
    const edit = MarkdownLink.createUpdateLinkEdit(args.sourceLink.data, {
      target: identifier,
    });
    if (edit.newText !== args.sourceLink.data.rawText) {
      const updateLink = new WorkspaceEdit();
      const uri = toVsCodeUri(args.sourceLink.uri);
      updateLink.replace(
        uri,
        toVsCodeRange(args.sourceLink.range),
        edit.newText
      );
      await workspace.applyEdit(updateLink);
    }
  }

  return createdNote;
}

export const CREATE_NOTE_COMMAND = {
  command: 'foam-vscode.create-note',

  forPlaceholder: (
    sourceLink: Location<ResourceLink>,
    defaultExtension: string,
    extra: Partial<CreateNoteArgs> = {}
  ): CommandDescriptor<CreateNoteArgs> => {
    const endsWithDefaultExtension = new RegExp(defaultExtension + '$');
    const { target: placeholder } = MarkdownLink.analyzeLink(sourceLink.data);
    const title = placeholder.endsWith(defaultExtension)
      ? placeholder.replace(endsWithDefaultExtension, '')
      : placeholder;
    const notePath = placeholder.endsWith(defaultExtension)
      ? placeholder
      : placeholder + defaultExtension;
    return {
      name: CREATE_NOTE_COMMAND.command,
      params: {
        title,
        notePath,
        sourceLink,
        ...extra,
      },
    };
  },
};

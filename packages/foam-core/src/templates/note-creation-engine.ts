import { Resolver } from './variable-resolver';
import { Foam } from '../model/foam';
import { URI } from '../model/uri';
import { Logger } from '../utils/log';
import {
  NoteCreationResult,
  JSTemplateResult,
  NoteCreationTrigger,
  ProcessedTemplate,
  Template,
  TemplateContext,
  isCommandTrigger,
  isPlaceholderTrigger,
} from './note-creation-types';
import { extractFoamTemplateFrontmatterMetadata } from '../utils/template-frontmatter-parser';
const FILEPATH_UNALLOWED_CHARS = '<>?*"|';

function sanitizeFilepath(filepath: string): string {
  const escapedChars = FILEPATH_UNALLOWED_CHARS.replace(/[\\^\-\]]/g, '\\$&');
  const regex = new RegExp(`[${escapedChars}]`, 'g');
  return filepath.replace(regex, '-');
}

export interface ProcessTemplateOptions {
  /**
   * Target for a markdown template that does not set a `filepath`. Used as
   * given — a relative URI stays relative — and without requesting a title.
   * Ignored by JavaScript templates.
   */
  defaultFilepath?: URI;
  /**
   * Whether the client can open the note as an unsaved editor. When set, a
   * markdown template with no `filepath` and no `defaultFilepath` yields an
   * `UnsavedNoteResult`, suggesting a name only when a title is
   * already available (see `Resolver.isTitleAvailable`). Clients without
   * the capability derive a filename from the title.
   */
  canOpenUnsaved?: boolean;
}

export class NoteCreationEngine {
  constructor(private foam: Foam) {}

  /**
   * Processes a template and generates note content and filepath
   * This method only handles template processing, not file creation
   *
   * @param resolver Resolver instance with all variables pre-configured
   * @returns Promise resolving to the generated content and filepath; to an
   * `UnsavedNoteResult` instead only when `options.canOpenUnsaved` is set
   */
  processTemplate(
    trigger: NoteCreationTrigger,
    template: Template,
    resolver: Resolver,
    options?: ProcessTemplateOptions & { canOpenUnsaved?: false }
  ): Promise<NoteCreationResult>;
  processTemplate(
    trigger: NoteCreationTrigger,
    template: Template,
    resolver: Resolver,
    options?: ProcessTemplateOptions
  ): Promise<ProcessedTemplate>;
  async processTemplate(
    trigger: NoteCreationTrigger,
    template: Template,
    resolver: Resolver,
    options: ProcessTemplateOptions = {}
  ): Promise<ProcessedTemplate> {
    Logger.info(`Processing ${template.type} template`);
    this.logTriggerInfo(trigger);

    let result: ProcessedTemplate | null = null;
    switch (template.type) {
      case 'javascript':
        result = await this.executeJSTemplate(trigger, template, resolver);
        break;
      case 'markdown':
        result = await this.executeMarkdownTemplate(
          template,
          resolver,
          options
        );
        break;
      default:
        throw new Error(`Unsupported template type: ${(template as any).type}`);
    }

    return result;
  }

  private async executeJSTemplate(
    trigger: NoteCreationTrigger,
    template: Template & { type: 'javascript' },
    resolver: Resolver
  ): Promise<NoteCreationResult> {
    const templateContext: TemplateContext = {
      trigger,
      resolver,
      foam: this.foam,
      foamDate: resolver.foamDate,
    };

    try {
      const result = await template.createNote(templateContext);

      this.validateJSTemplateResult(result);

      let filepath = result.filepath;
      if (!(filepath instanceof URI)) {
        const isAbsolutePath =
          filepath.startsWith('/') || /^[a-zA-Z]:/.test(filepath);
        filepath = isAbsolutePath
          ? this.foam.workspace.resolveNoteUri(filepath)
          : new URI({ scheme: 'file', path: filepath.replace(/\\/g, '/') });
      }
      return {
        ...result,
        filepath,
        content: await resolver.resolveText(result.content),
      };
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      Logger.error(`JavaScript template execution failed: ${errorMessage}`);
      throw new Error(`JavaScript template execution failed: ${errorMessage}`);
    }
  }

  private async executeMarkdownTemplate(
    template: Template & { type: 'markdown' },
    resolver: Resolver,
    options: ProcessTemplateOptions
  ): Promise<ProcessedTemplate> {
    const resolvedContent = await resolver.resolveText(template.content);

    const [frontmatterMetadata, cleanContent] =
      extractFoamTemplateFrontmatterMetadata(resolvedContent);

    const metadata = new Map([
      ...(template.metadata ?? new Map()),
      ...frontmatterMetadata,
    ]);

    const templateFilepath = metadata.get('filepath');
    if (!templateFilepath && options.defaultFilepath) {
      return { filepath: options.defaultFilepath, content: cleanContent };
    }

    if (!templateFilepath && options.canOpenUnsaved) {
      return resolver.isTitleAvailable()
        ? {
            unsaved: true,
            content: cleanContent,
            suggestedFilepath: this.toTargetUri(
              await this.generateDefaultFilepath(resolver)
            ),
          }
        : { unsaved: true, content: cleanContent };
    }

    return {
      filepath: this.toTargetUri(
        templateFilepath ?? (await this.generateDefaultFilepath(resolver))
      ),
      content: cleanContent,
    };
  }

  private toTargetUri(rawFilepath: string): URI {
    const filepath = sanitizeFilepath(rawFilepath);
    const isAbsolutePath =
      filepath.startsWith('/') || /^[a-zA-Z]:/.test(filepath);
    return isAbsolutePath
      ? this.foam.workspace.resolveNoteUri(filepath)
      : new URI({ scheme: 'file', path: filepath.replace(/\\/g, '/') });
  }

  private async generateDefaultFilepath(resolver: Resolver): Promise<string> {
    const name =
      (await resolver.resolveFromName('FOAM_TITLE_SAFE')) || 'untitled';
    return `${name}.md`;
  }

  private validateJSTemplateResult(
    result: any
  ): asserts result is JSTemplateResult {
    if (!result || typeof result !== 'object') {
      throw new Error('JavaScript template must return an object');
    }

    if (
      !Object.prototype.hasOwnProperty.call(result, 'filepath') ||
      (typeof result.filepath !== 'string' && !(result.filepath instanceof URI))
    ) {
      throw new Error(
        'JavaScript template result must have a "filepath" property of type string or URI'
      );
    }

    if (
      !Object.prototype.hasOwnProperty.call(result, 'content') ||
      typeof result.content !== 'string'
    ) {
      throw new Error(
        'JavaScript template result must have a "content" property of type string'
      );
    }

    const invalidChars = /[<>:"|?*\x00-\x1F]/; // eslint-disable-line no-control-regex -- control characters are what it rejects
    if (
      result.filepath instanceof URI &&
      invalidChars.test(result.filepath.path)
    ) {
      throw new Error(
        'JavaScript template result "filepath" contains invalid characters'
      );
    }
  }

  private logTriggerInfo(trigger: NoteCreationTrigger): void {
    if (isCommandTrigger(trigger)) {
      Logger.info(`Note creation triggered by command: ${trigger.command}`);
      if (trigger.params) {
        Logger.info(`Command params:`, trigger.params);
      }

      switch (trigger.command) {
        case 'foam-vscode.open-daily-note': {
          const date = trigger.params?.date;
          Logger.info(`Daily note for date: ${date}`);
          break;
        }
        case 'foam-vscode.create-note-from-template': {
          const templateUri = trigger.params?.templateUri;
          Logger.info(`Using template: ${templateUri}`);
          break;
        }
        default:
          Logger.info(`Generic command: ${trigger.command}`);
      }
    } else if (isPlaceholderTrigger(trigger)) {
      const sourceNote = trigger.sourceNote;
      Logger.info(`Creating note from placeholder in: ${sourceNote.title}`);
      Logger.info(`Source URI: ${sourceNote.uri}`);
    }
  }
}

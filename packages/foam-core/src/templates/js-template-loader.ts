import * as vm from 'vm';
import { URI } from '../model/uri';
import { CreateNoteFunction, TemplateContext } from './note-creation-types';
import { createTemplateGlobals } from './js-template-sandbox';
import { Logger } from '../utils/log';

export class JSTemplateError extends Error {
  constructor(
    message: string,
    public readonly templatePath: string
  ) {
    super(`JavaScript template error in ${templatePath}: ${message}`);
    this.name = 'JSTemplateError';
  }
}

/**
 * Execution uses Node's `vm` module, which is not a security boundary: a
 * template runs with full access to the host, so load only trusted ones.
 * `vm` provides a clean global namespace and a wall-clock execution timeout.
 */
export class JSTemplateLoader {
  private static readonly EXECUTION_TIMEOUT_MS = 10000;
  private static readonly VM_OPTIONS: vm.RunningScriptOptions = {
    timeout: JSTemplateLoader.EXECUTION_TIMEOUT_MS,
    displayErrors: true,
  };

  constructor(private readonly readFile: (uri: URI) => Promise<string>) {}

  async loadFunction(template: URI): Promise<CreateNoteFunction> {
    try {
      Logger.info(`Loading JavaScript template: ${template.path}`);

      const templateCode = await this.readFile(template);

      if (!templateCode) {
        throw new JSTemplateError(
          `Template file not found or empty`,
          template.path
        );
      }

      return this.createFunctionFromCode(templateCode, template);
    } catch (error) {
      if (error instanceof JSTemplateError) {
        throw error;
      }
      throw new JSTemplateError(
        `Failed to load template: ${
          error instanceof Error ? error.message : String(error)
        }`,
        template.path
      );
    }
  }

  private createFunctionFromCode(
    code: string,
    template: URI
  ): CreateNoteFunction {
    try {
      this.validateTemplateCode(code, template);

      const context = vm.createContext({});

      const script = new vm.Script(code, {
        filename: template.toFsPath(),
        lineOffset: 0,
        columnOffset: 0,
      });

      script.runInContext(context, JSTemplateLoader.VM_OPTIONS);

      const createNote = context.createNote;
      if (typeof createNote !== 'function') {
        throw new JSTemplateError(
          'Template must declare a createNote function',
          template.path
        );
      }

      return async (noteContext: TemplateContext) => {
        try {
          Object.assign(context, createTemplateGlobals(noteContext));

          const result = await createNote(noteContext);

          this.validateResult(result, template);

          return result;
        } catch (error) {
          if (error instanceof JSTemplateError) {
            throw error;
          }
          throw new JSTemplateError(
            `Template execution failed: ${
              error instanceof Error ? error.message : String(error)
            }`,
            template.path
          );
        }
      };
    } catch (error) {
      if (error instanceof JSTemplateError) {
        throw error;
      }
      throw new JSTemplateError(
        `Failed to create function: ${
          error instanceof Error ? error.message : String(error)
        }`,
        template.path
      );
    }
  }

  private validateTemplateCode(code: string, template: URI): void {
    if (
      !code.includes('function createNote') &&
      !code.includes('createNote =')
    ) {
      throw new JSTemplateError(
        'Template must define a createNote function',
        template.path
      );
    }
  }

  private validateResult(result: any, template: URI): void {
    if (!result || typeof result !== 'object') {
      throw new JSTemplateError(
        'Template must return an object with filepath and content properties',
        template.path
      );
    }

    if (typeof result.filepath !== 'string' || !result.filepath.trim()) {
      throw new JSTemplateError(
        'Template result must have a non-empty filepath string',
        template.path
      );
    }

    if (typeof result.content !== 'string') {
      throw new JSTemplateError(
        'Template result must have a content string',
        template.path
      );
    }
  }
}

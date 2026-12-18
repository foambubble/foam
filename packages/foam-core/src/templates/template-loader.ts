import { FoamError } from '../common/errors';
import { URI } from '../model/uri';
import {
  Template,
  TemplateContext,
  JSTemplateResult,
} from './note-creation-types';
import { extractFoamTemplateFrontmatterMetadata } from '../utils/template-frontmatter-parser';
import { JSTemplateLoader } from './js-template-loader';

export class TemplateLoader {
  private jsTemplateLoader: JSTemplateLoader;

  constructor(
    private readonly readFile: (uri: URI) => Promise<string>,
    private readonly isTrusted: boolean
  ) {
    this.jsTemplateLoader = new JSTemplateLoader(readFile);
  }

  async loadTemplate(template: URI): Promise<Template> {
    if (template.path.endsWith('.js')) {
      if (!this.isTrusted) {
        throw new FoamError(
          'untrusted_workspace',
          `JavaScript template ${template.path} was not executed: the workspace is not trusted. JS templates can run arbitrary code, so they only execute in trusted workspaces.`,
          { templatePath: template.path }
        );
      }
      return await this.loadJavaScriptTemplate(template);
    } else {
      return await this.loadMarkdownTemplate(template);
    }
  }

  private async loadJavaScriptTemplate(template: URI): Promise<Template> {
    const createNoteFunction =
      await this.jsTemplateLoader.loadFunction(template);

    const createNote = async (
      context: TemplateContext
    ): Promise<JSTemplateResult> => {
      const result = await createNoteFunction(context);
      return result;
    };

    return {
      type: 'javascript',
      createNote,
    };
  }

  private async loadMarkdownTemplate(template: URI): Promise<Template> {
    const content = await this.readFile(template);

    const [metadata] = extractFoamTemplateFrontmatterMetadata(content);

    return {
      type: 'markdown',
      content,
      metadata,
    };
  }
}

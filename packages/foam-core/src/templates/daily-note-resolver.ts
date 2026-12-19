import { URI } from '../model/uri';
import { Foam } from '../model/foam';
import { TemplateLoader } from './template-loader';
import { NoteCreationEngine } from './note-creation-engine';
import { NoteCreationResult } from './note-creation-types';
import { prepareDailyNote } from './daily-note-creation';

export interface ResolveDailyNoteOptions {
  locale?: string;
  isTrusted?: boolean;
}

/**
 * Resolves the daily note content and filepath for a given date, as
 * {@link prepareDailyNote} describes it. Loads the template, which for a
 * JavaScript template means running it in Node's `vm`.
 *
 * @param templateUri The daily note template, or `undefined` when there is none
 */
export async function resolveDailyNote(
  date: Date,
  templateUri: URI | undefined,
  foam: Foam,
  readFile: (uri: URI) => Promise<string>,
  options: ResolveDailyNoteOptions = {}
): Promise<NoteCreationResult> {
  const { locale = 'default', isTrusted = false } = options;

  const template =
    templateUri &&
    (await new TemplateLoader(readFile, isTrusted).loadTemplate(templateUri));
  const daily = prepareDailyNote(date, template, foam.workspace, locale);
  return new NoteCreationEngine(foam).processTemplate(
    daily.trigger,
    daily.template,
    daily.resolver,
    { defaultFilepath: daily.fallbackFilepath }
  );
}

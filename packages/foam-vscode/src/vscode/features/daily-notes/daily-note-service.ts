import { window, workspace } from 'vscode';
import {
  Config,
  dailyNoteName,
  DEFAULT_DAILY_NOTE_TEMPLATE,
  prepareDailyNote,
} from '@foam/core';
import { Foam } from '@foam/core';
import {
  getDailyNoteTemplateUri,
  getTemplatesDir,
} from '../../../vscode/services/template-service';
import { NoteFactory } from '../../../vscode/services/note-factory';
import { readFile, writeFile } from '../../services/editor';
import { TemplateLoader } from '@foam/core/scripting';

/** A `[[link]]` per date, named as the daily-note template names the note. */
export async function getDailyNoteLinks(dates: Date[]): Promise<string[]> {
  const templateUri = await getDailyNoteTemplateUri();
  const template =
    templateUri && !templateUri.path.endsWith('.js')
      ? await new TemplateLoader(
          async uri => (await readFile(uri)) ?? '',
          false
        ).loadTemplate(templateUri)
      : undefined;
  return Promise.all(
    dates.map(
      async date =>
        `[[${await dailyNoteName(date, template, Config.getDateLocale())}]]`
    )
  );
}

/** Creates the note if it doesn't exist; does nothing without `date`. */
export async function openDailyNoteFor(date: Date | undefined, foam: Foam) {
  if (date == null) {
    return;
  }

  await createDailyNoteIfNotExists(date, foam);
}

export const CREATE_DAILY_NOTE_WARNING_RESPONSE = 'Create daily note template';

/** Opens the daily note, creating it if it doesn't exist. */
export async function createDailyNoteIfNotExists(targetDate: Date, foam: Foam) {
  const templateUri = await getDailyNoteTemplateUri();
  const template =
    templateUri &&
    (await new TemplateLoader(
      async uri => (await readFile(uri)) ?? '',
      workspace.isTrusted
    ).loadTemplate(templateUri));

  if (!templateUri) {
    window
      .showWarningMessage(
        'No daily note template found. Create a daily note template to avoid this warning and customize your daily note.',
        CREATE_DAILY_NOTE_WARNING_RESPONSE
      )
      .then(async action => {
        if (action === CREATE_DAILY_NOTE_WARNING_RESPONSE) {
          await writeFile(
            getTemplatesDir().joinPath('daily-note.md'),
            DEFAULT_DAILY_NOTE_TEMPLATE
          );
        }
      });
  }

  const daily = prepareDailyNote(
    targetDate,
    template,
    foam.workspace,
    Config.getDateLocale()
  );

  return NoteFactory.createNote(foam, {
    trigger: daily.trigger,
    resolver: daily.resolver,
    loadTemplate: async () => daily.template,
    fallbackFilepath: daily.fallbackFilepath,
    onFileExists: 'open',
  });
}

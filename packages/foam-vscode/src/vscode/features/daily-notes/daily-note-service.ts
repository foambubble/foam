import { window, workspace } from 'vscode';
import {
  Config,
  dailyNoteName,
  DEFAULT_DAILY_NOTE_TEMPLATE,
  IgnoredDailyNoteSettingsNotice,
  ignoredDailyNoteSettingsNotice,
  prepareDailyNote,
  URI,
} from '@foam/core';
import { Foam } from '@foam/core';
import {
  getDailyNoteTemplateUri,
  getTemplatesDir,
} from '../../../vscode/services/template-service';
import { NoteFactory } from '../../../vscode/services/note-factory';
import { focusNote, readFile, writeFile } from '../../services/editor';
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
export const OPEN_DAILY_NOTE_TEMPLATE_RESPONSE = 'Open daily note template';

/**
 * Opens the daily note, creating it if it doesn't exist. Creates nothing,
 * returning `undefined`, when ignored `foam.openDailyNote.*` settings would
 * have placed the note and the user doesn't create a template that keeps them.
 */
export async function createDailyNoteIfNotExists(targetDate: Date, foam: Foam) {
  const templateUri = await getDailyNoteTemplateUri();
  const loader = new TemplateLoader(
    async uri => (await readFile(uri)) ?? '',
    workspace.isTrusted
  );
  let template = templateUri && (await loader.loadTemplate(templateUri));

  const notice = ignoredDailyNoteSettingsNotice(
    template,
    Config.getLegacyDailyNoteSettings(),
    foam.workspace.roots
  );
  if (notice) {
    const keepingTemplate = await askToKeepLegacySettings(templateUri, notice);
    if (!keepingTemplate) {
      return undefined;
    }
    template = await loader.loadTemplate(keepingTemplate);
  } else if (!templateUri) {
    window
      .showWarningMessage(
        'No daily note template found. Create a daily note template to avoid this warning and customize your daily note.',
        CREATE_DAILY_NOTE_WARNING_RESPONSE
      )
      .then(async action => {
        if (action === CREATE_DAILY_NOTE_WARNING_RESPONSE) {
          await writeFile(
            dailyNoteTemplateTarget(),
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

const dailyNoteTemplateTarget = () =>
  getTemplatesDir().joinPath('daily-note.md');

async function askToKeepLegacySettings(
  templateUri: URI | undefined,
  notice: IgnoredDailyNoteSettingsNotice
): Promise<URI | undefined> {
  const options = { modal: true, detail: notice.detail };
  switch (notice.fix.kind) {
    case 'create-template': {
      const action = await window.showWarningMessage(
        notice.message,
        options,
        CREATE_DAILY_NOTE_WARNING_RESPONSE
      );
      if (action !== CREATE_DAILY_NOTE_WARNING_RESPONSE) {
        return undefined;
      }
      const target = dailyNoteTemplateTarget();
      await writeFile(target, notice.fix.template);
      return target;
    }
    case 'add-filepath': {
      const action = await window.showWarningMessage(
        notice.message,
        options,
        OPEN_DAILY_NOTE_TEMPLATE_RESPONSE
      );
      if (action === OPEN_DAILY_NOTE_TEMPLATE_RESPONSE && templateUri) {
        await focusNote(templateUri, false);
      }
      return undefined;
    }
    case 'none':
      await window.showWarningMessage(notice.message, options);
      return undefined;
  }
}

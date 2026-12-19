import {
  QuickPickItem,
  RelativePattern,
  commands,
  window,
  workspace,
} from 'vscode';
import { URI } from '@foam/core';
import {
  findFirstTemplate,
  getDailyNoteTemplateCandidateUris,
  getNewNoteTemplateCandidateUris,
  getTemplatesDir as getTemplatesDirIn,
  isPathWithin,
} from '@foam/core';
import { extractFoamTemplateFrontmatterMetadata } from '@foam/core';
import { fromVsCodeUri, toVsCodeUri } from '../utils/vsc-utils';
import { fileExists, focusNote, readFile } from './editor';

const DEFAULT_NEW_NOTE_TEMPLATE = `---
foam_template:
  filepath: '$FOAM_TITLE_SAFE.md'
---
# \${1:$TM_FILENAME_BASE}

Welcome to Foam templates.

What you see in the heading is a placeholder
- it allows you to quickly move through positions of the new note by pressing TAB, e.g. to easily fill fields
- a placeholder optionally has a default value, which can be some text or, as in this case, a [variable](https://code.visualstudio.com/docs/editor/userdefinedsnippets#_variables)
  - when landing on a placeholder, the default value is already selected so you can easily replace it
- a placeholder can define a list of values, e.g.: \${2|one,two,three|}
- you can use variables even outside of placeholders, here is today's date: \${CURRENT_YEAR}/\${CURRENT_MONTH}/\${CURRENT_DATE}

For a full list of features see [the VS Code snippets page](https://code.visualstudio.com/docs/editor/userdefinedsnippets#_snippet-syntax).

## To get started

1. edit this file to create the shape new notes from this template will look like
2. create a note from this template by running the \`Foam: Create New Note From Template\` command
`;

/** The templates folder of the first workspace root. */
export const getTemplatesDir = () =>
  getTemplatesDirIn(fromVsCodeUri(workspace.workspaceFolders![0].uri));

const getAllTemplatesDirs = () =>
  workspace.workspaceFolders!.map(folder =>
    getTemplatesDirIn(fromVsCodeUri(folder.uri))
  );

export const getDefaultTemplateUri = () =>
  findFirstTemplate(
    getAllTemplatesDirs(),
    getNewNoteTemplateCandidateUris,
    fileExists
  );

export const getDailyNoteTemplateUri = () =>
  findFirstTemplate(
    getAllTemplatesDirs(),
    getDailyNoteTemplateCandidateUris,
    fileExists
  );

/** The files directly in each workspace root's templates folder. */
export async function getTemplates(): Promise<URI[]> {
  const found = await Promise.all(
    getAllTemplatesDirs().map(dir =>
      // ripgrep walks everything under the folder it searches from.
      workspace.findFiles(
        new RelativePattern(toVsCodeUri(dir), '*.{md,js}'),
        null
      )
    )
  );
  return found.flat().map(uri => fromVsCodeUri(uri));
}

async function getTemplateMetadata(
  templateUri: URI
): Promise<Map<string, string>> {
  const contents = (await readFile(templateUri)) ?? '';
  const [templateMetadata] = extractFoamTemplateFrontmatterMetadata(contents);
  return templateMetadata;
}

export async function askUserForTemplate() {
  const templates = await getTemplates();
  if (templates.length === 0) {
    return offerToCreateTemplate();
  }

  const templatesMetadata = (
    await Promise.all(
      templates.map(async templateUri => {
        const metadata = await getTemplateMetadata(templateUri);
        const templatePath = templateUri.getBasename();
        metadata.set('templatePath', templatePath);
        const folder = workspace.workspaceFolders?.find(candidate =>
          isPathWithin(templateUri.path, fromVsCodeUri(candidate.uri).path)
        )?.name;
        const label = metadata.get('name') || templatePath;
        return { templateUri, metadata, folder, label };
      })
    )
  ).sort((t1, t2) => sortTemplatesMetadata(t1.metadata, t2.metadata));

  const foldersByLabel = new Map<string, Set<string | undefined>>();
  for (const { label, folder } of templatesMetadata) {
    foldersByLabel.set(
      label,
      (foldersByLabel.get(label) ?? new Set()).add(folder)
    );
  }

  const items: (QuickPickItem & { templateUri: URI })[] = await Promise.all(
    templatesMetadata.map(({ templateUri, metadata, folder, label }) => {
      const description = [
        metadata.get('name') ? metadata.get('templatePath') : undefined,
        foldersByLabel.get(label)!.size > 1 ? folder : undefined,
      ]
        .filter(Boolean)
        .join(' · ');
      const detail = metadata.get('description');
      const item: QuickPickItem & { templateUri: URI } = { label, templateUri };
      if (description) {
        item.description = description;
      }
      if (detail) {
        item.detail = detail;
      }
      return item;
    })
  );

  const selectedTemplate = await window.showQuickPick(items, {
    placeHolder: 'Select a template to use.',
  });

  return selectedTemplate?.templateUri;
}

async function offerToCreateTemplate(): Promise<void> {
  const response = await window.showQuickPick(['Yes', 'No'], {
    placeHolder:
      'No templates available. Would you like to create one instead?',
  });
  if (response === 'Yes') {
    commands.executeCommand('foam-vscode.create-new-template');
    return;
  }
}

function sortTemplatesMetadata(
  t1: Map<string, string>,
  t2: Map<string, string>
) {
  const name1 = t1.get('name');
  const name2 = t2.get('name');
  if (name1 === undefined && name2 !== undefined) {
    return 1;
  }
  if (name1 !== undefined && name2 === undefined) {
    return -1;
  }

  const pathSortOrder = t1
    .get('templatePath')!
    .localeCompare(t2.get('templatePath')!);

  if (name1 === undefined || name2 === undefined) {
    return pathSortOrder;
  }

  const nameSortOrder = name1.localeCompare(name2);
  return nameSortOrder || pathSortOrder;
}

export const createTemplate = async (): Promise<void> => {
  const defaultFilename = 'new-template.md';
  const defaultTemplate = getTemplatesDir().joinPath(defaultFilename);
  const fsPath = defaultTemplate.toFsPath();
  const filename = await window.showInputBox({
    prompt: `Enter the filename for the new template`,
    value: fsPath,
    valueSelection: [fsPath.length - defaultFilename.length, fsPath.length - 3],
    validateInput: async value =>
      value.trim().length === 0
        ? 'Please enter a value'
        : (await fileExists(getTemplatesDir().forPath(value)))
          ? 'File already exists'
          : undefined,
  });
  if (filename === undefined) {
    return;
  }

  const filenameURI = defaultTemplate.forPath(filename);
  await workspace.fs.writeFile(
    toVsCodeUri(filenameURI),
    new TextEncoder().encode(DEFAULT_NEW_NOTE_TEMPLATE)
  );
  await focusNote(filenameURI, false);
};

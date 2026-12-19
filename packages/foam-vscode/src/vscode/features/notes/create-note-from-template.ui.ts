import { expect, test } from 'vitest';
import { openVSCode } from '../../../test/ui/open-vscode';

const FILES = {
  'garden.md': '# Garden\n',
  '.foam/templates/plant.md': `---
foam_template:
  name: Plant
  description: A plant to grow, filed under plants/
  filepath: 'plants/$FOAM_SLUG.md'
---
# $FOAM_TITLE

Sow:
`,
};

const DRAWN = { timeout: 15_000 };

test('a template picked by its name asks for a title, and opens the new note where the template files it', async () => {
  const vscode = await openVSCode({ files: FILES });
  await vscode.runCommand('Foam: Create New Note From Template');

  await vscode.page
    .getByRole('listbox', { name: 'Select a template to use.' })
    .getByRole('option', { name: /^Plant, .*A plant to grow/ })
    .click();
  await vscode.page.getByRole('textbox', { name: 'input' }).waitFor();
  await vscode.page.keyboard.type('Basil');
  await vscode.page.keyboard.press('Enter');

  await expect
    .poll(() => vscode.editorLines(), {
      ...DRAWN,
      message: 'the new note is open, filled from the template',
    })
    .toEqual(expect.arrayContaining(['# Basil', 'Sow:']));
  const explorerRows = () =>
    vscode.page
      .getByRole('tree', { name: 'Files Explorer' })
      .getByRole('treeitem')
      .evaluateAll(items =>
        items.map(
          i => `${i.getAttribute('aria-level')} ${i.getAttribute('aria-label')}`
        )
      );
  await expect
    .poll(explorerRows, {
      ...DRAWN,
      message: 'the note is saved in the plants folder',
    })
    .toEqual(expect.arrayContaining(['1 plants', '2 basil.md']));
});

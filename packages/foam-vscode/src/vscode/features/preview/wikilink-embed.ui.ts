import { expect, test } from 'vitest';
import { openVSCode } from '../../../test/ui/open-vscode';

const NOTES = {
  'garden.md': '# Garden\n\nThe plan for this year.\n\n![[watering]]\n',
  'watering.md':
    '# Watering\n\nWater in the morning, at the base of the plant.\n',
};

const DRAWN = { timeout: 15_000 };

test("the Markdown preview shows an embedded note's text where the embed is", async () => {
  const vscode = await openVSCode({ files: NOTES });
  await vscode.openFile('garden.md');
  await vscode.runCommand('Markdown: Open Preview to the Side');

  // the preview draws a new frame when it re-renders, so it is found each time
  const previewText = async () =>
    (await vscode.webview('.markdown-body'))
      .locator('.markdown-body')
      .innerText();
  await expect
    .poll(previewText, {
      ...DRAWN,
      message: "the embedded note's text is in the preview",
    })
    .toContain('Water in the morning, at the base of the plant.');
});

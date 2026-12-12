import {
  commands,
  ExtensionContext,
  TextDocument,
  TextEdit,
  window,
  workspace,
} from 'vscode';
import { getDocumentEOL, isMdDocument } from '../../services/editor';
import { Foam } from '@foam/core';
import { FoamWorkspace } from '@foam/core';
import { generateLinkReferences } from '@foam/core';
import type { WikilinkDefinitionSetting } from '@foam/core';
import { fromVsCodeUri, toVsCodeRange } from '../../utils/vsc-utils';
import { ResourceParser } from '@foam/core';
import { IMatcher } from '@foam/core';

export default async function activate(
  context: ExtensionContext,
  foamPromise: Promise<Foam>
) {
  const foam = await foamPromise;

  context.subscriptions.push(
    commands.registerCommand(
      'foam-vscode.update-wikilink-definitions',
      async () => {
        const editor = window.activeTextEditor;
        if (!editor) {
          return;
        }
        const edits = await getWikilinkDefinitionEdits(
          editor.document,
          foam.workspace,
          foam.services.parser,
          foam.services.matcher
        );
        if (edits.length > 0) {
          await editor.edit(editBuilder => {
            edits.forEach(edit =>
              editBuilder.replace(edit.range, edit.newText)
            );
          });
        }
      }
    ),
    workspace.onWillSaveTextDocument(e => {
      e.waitUntil(
        getWikilinkDefinitionEdits(
          e.document,
          foam.workspace,
          foam.services.parser,
          foam.services.matcher
        )
      );
    })
  );
}

export function getWikilinkDefinitionSetting(): WikilinkDefinitionSetting {
  return workspace
    .getConfiguration('foam.edit')
    .get('linkReferenceDefinitions', 'off');
}

/**
 * The edits that bring the document's link reference definitions up to date.
 */
async function getWikilinkDefinitionEdits(
  doc: TextDocument,
  fWorkspace: FoamWorkspace,
  fParser: ResourceParser,
  fMatcher: IMatcher
): Promise<TextEdit[]> {
  if (!isMdDocument(doc) || !fMatcher.isMatch(fromVsCodeUri(doc.uri))) {
    return [];
  }

  // `off` means Foam doesn't manage definitions, so saving writes nothing
  const setting = getWikilinkDefinitionSetting();
  if (setting === 'off') {
    return [];
  }

  const eol = getDocumentEOL(doc);
  const text = doc.getText();
  const resource = fParser.parse(fromVsCodeUri(doc.uri), text);
  const updates = generateLinkReferences(
    resource,
    text,
    eol,
    fWorkspace,
    setting
  );
  return updates.map(update =>
    TextEdit.replace(toVsCodeRange(update.range), update.newText)
  );
}

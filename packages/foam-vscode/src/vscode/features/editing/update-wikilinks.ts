import {
  CancellationToken,
  CodeLens,
  CodeLensProvider,
  commands,
  ExtensionContext,
  languages,
  Range,
  TextDocument,
  TextEdit,
  window,
  workspace,
  Position,
} from 'vscode';
import {
  getDocumentEOL,
  getFoamDocSelectors,
  isMdDocument,
} from '../../services/editor';
import { Foam } from '@foam/core';
import { FoamWorkspace } from '@foam/core';
import {
  LINK_REFERENCE_DEFINITION_FOOTER,
  LINK_REFERENCE_DEFINITION_HEADER,
  generateLinkReferences,
} from '@foam/core';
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
    }),
    languages.registerCodeLensProvider(
      getFoamDocSelectors(),
      new WikilinkReferenceCodeLensProvider(
        foam.workspace,
        foam.services.parser
      )
    )
  );
}

export function getWikilinkDefinitionSetting():
  | 'withExtensions'
  | 'withoutExtensions'
  | 'off' {
  return workspace
    .getConfiguration('foam.edit')
    .get('linkReferenceDefinitions', 'withoutExtensions');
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

  const setting = getWikilinkDefinitionSetting();
  const eol = getDocumentEOL(doc);
  const text = doc.getText();

  if (setting === 'off') {
    const { range } = detectDocumentWikilinkDefinitions(text, eol);
    return range ? [TextEdit.delete(toVsCodeRange(range))] : [];
  }

  const resource = fParser.parse(fromVsCodeUri(doc.uri), text);
  const updates = generateLinkReferences(
    resource,
    text,
    eol,
    fWorkspace,
    setting === 'withExtensions'
  );
  return updates.map(update =>
    TextEdit.replace(toVsCodeRange(update.range), update.newText)
  );
}

/**
 * Detects the range of the wikilink definitions in the document.
 */
function detectDocumentWikilinkDefinitions(text: string, eol: string) {
  const lines = text.split(eol);

  const headerLine = lines.findIndex(
    line => line === LINK_REFERENCE_DEFINITION_HEADER
  );
  const footerLine = lines.findIndex(
    line => line === LINK_REFERENCE_DEFINITION_FOOTER
  );

  if (headerLine < 0 || footerLine < 0 || headerLine >= footerLine) {
    return { range: null, definitions: null };
  }

  const range = new Range(
    new Position(headerLine, 0),
    new Position(footerLine, lines[footerLine].length)
  );
  const definitions = lines.slice(headerLine, footerLine).join(eol);

  return { range, definitions };
}

/**
 * Provides a code lens to update the wikilink definitions in the document.
 */
class WikilinkReferenceCodeLensProvider implements CodeLensProvider {
  constructor(
    private fWorkspace: FoamWorkspace,
    private fParser: ResourceParser
  ) {}

  public async provideCodeLenses(
    document: TextDocument,
    _: CancellationToken
  ): Promise<CodeLens[]> {
    const eol = getDocumentEOL(document);
    const text = document.getText();

    const { range } = detectDocumentWikilinkDefinitions(text, eol);
    if (!range) {
      return [];
    }
    const setting = getWikilinkDefinitionSetting();

    const resource = this.fParser.parse(fromVsCodeUri(document.uri), text);
    const update = await generateLinkReferences(
      resource,
      text,
      eol,
      this.fWorkspace,
      setting === 'withExtensions'
    );

    const status = update == null ? 'up to date' : 'out of date';

    return [
      new CodeLens(range, {
        command:
          update == null ? '' : 'foam-vscode.update-wikilink-definitions',
        title: `Wikilink definitions (${status})`,
        arguments: [],
      }),
    ];
  }
}

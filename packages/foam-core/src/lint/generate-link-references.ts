import { NoteLinkDefinition, Resource, ResourceLink } from '../model/note';
import { Range } from '../model/range';
import { createMarkdownReferences } from '../services/markdown-provider';
import { FoamWorkspace } from '../model/workspace';
import { TextEdit } from '../services/text-edit';
import { getLinkDefinitions } from '../services/markdown-parser';
import type { WikilinkDefinitionSetting } from '../config';

export const generateLinkReferences = (
  note: Resource,
  currentNoteText: string,
  eol: string,
  workspace: FoamWorkspace,
  setting: WikilinkDefinitionSetting
): TextEdit[] => {
  if (setting === 'off') {
    return [];
  }

  const lines = currentNoteText.split(eol);
  const nLines = lines.length;

  const updatedWikilinkDefinitions =
    setting === 'none'
      ? []
      : createMarkdownReferences(workspace, note, setting === 'withExtensions');

  const existingWikilinkDefinitions = getLinkDefinitions(currentNoteText);

  const toAddWikilinkDefinitions = updatedWikilinkDefinitions.filter(
    newDef =>
      !existingWikilinkDefinitions.some(
        existingDef => existingDef.label === newDef.label
      )
  );
  // External definitions, and those a Markdown reference link reads, are the
  // author's: Foam neither corrects nor removes them. Wikilinks are excluded
  // from the second check: theirs are the definitions Foam owns, and the ones
  // `none` removes.
  const isAuthorDefinition = (def: NoteLinkDefinition) =>
    def.url.includes('://') ||
    note.links.some(
      link =>
        link.type !== 'wikilink' &&
        ResourceLink.isResolvedReference(link) &&
        link.definition.label === def.label
    );
  // A definition Foam owns is held to the setting even when it is already in
  // the file, otherwise a workspace can never converge on one spelling
  // (#1819). Only the URL is compared, so a hand-edited title survives.
  const toCorrectWikilinkDefinitions = existingWikilinkDefinitions.flatMap(
    existingDef => {
      const updatedDef = updatedWikilinkDefinitions.find(
        newDef => newDef.label === existingDef.label
      );
      return updatedDef &&
        updatedDef.url !== existingDef.url &&
        !isAuthorDefinition(existingDef)
        ? [{ ...existingDef, url: updatedDef.url }]
        : [];
    }
  );
  const toRemovedWikilinkDefinitions = existingWikilinkDefinitions.filter(
    existingDef =>
      !updatedWikilinkDefinitions.some(
        newDef => newDef.label === existingDef.label
      ) && !isAuthorDefinition(existingDef)
  );

  // Correcting replaces the definition where it stands, so the lines around
  // it — including definitions that already match — are left alone.
  const correctionEdits: TextEdit[] = toCorrectWikilinkDefinitions.map(def => ({
    range: def.range,
    newText: NoteLinkDefinition.format(def),
  }));
  const removalEdits: TextEdit[] = toRemovedWikilinkDefinitions.map(def => ({
    range: Range.create(def.range.start.line, 0, def.range.end.line + 1, 0),
    newText: '',
  }));

  if (toAddWikilinkDefinitions.length > 0) {
    // Every line of a definition, as its title can sit on the next line
    const deletedLines = new Set(
      toRemovedWikilinkDefinitions.flatMap(d =>
        Array.from(
          { length: d.range.end.line - d.range.start.line + 1 },
          (_, i) => d.range.start.line + i
        )
      )
    );
    const lastLineIndex = nLines - 1;
    let insertLineIndex = lastLineIndex;
    while (
      insertLineIndex > 0 &&
      (lines[insertLineIndex].trim() === '' ||
        deletedLines.has(insertLineIndex))
    ) {
      insertLineIndex--;
    }

    const definitions = toAddWikilinkDefinitions.map(def =>
      NoteLinkDefinition.format(def)
    );
    const wikilinkLabels = new Set(
      note.links
        .filter(link => link.type === 'wikilink')
        .map(link =>
          link.rawText.substring(link.isEmbed ? 3 : 2, link.rawText.length - 2)
        )
    );
    const isKeptFoamDefinitionAtInsert = existingWikilinkDefinitions.some(
      def =>
        wikilinkLabels.has(def.label) &&
        def.range?.start.line === insertLineIndex
    );
    const prefix = isKeptFoamDefinitionAtInsert ? eol : eol + eol;
    // The generated edit owns its surrounding EOLs; callers apply it verbatim.
    const text = prefix + definitions.join(eol) + eol;

    // This edit replaces everything after the insertion line, where only
    // blank lines and stale definitions are left. Deleting those definitions
    // as well would overlap it, and editors such as VS Code refuse
    // overlapping edits. A correction never does: it rewrites a kept
    // definition, which sits at or above the insertion line.
    return [
      ...correctionEdits,
      ...removalEdits.filter(edit => edit.range.start.line < insertLineIndex),
      {
        range: Range.create(
          insertLineIndex,
          lines[insertLineIndex].length,
          lastLineIndex,
          lines[lastLineIndex].length
        ),
        newText: text,
      },
    ];
  }

  return [...correctionEdits, ...removalEdits];
};

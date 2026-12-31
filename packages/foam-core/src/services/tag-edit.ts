import { FoamTags } from '../model/tags';
import { TextEdit, WorkspaceTextEdit } from './text-edit';
import { Location } from '../model/location';
import { Tag } from '../model/note';
import { URI } from '../model/uri';
import { Range } from '../model/range';
import { Position } from '../model/position';
import { isHashtagLabel, yamlSpellings } from '../utils/hashtags';

export interface TagEditResult {
  edits: WorkspaceTextEdit[];
  totalOccurrences: number;
}

export abstract class TagEdit {
  /**
   * @param oldTagLabel The current tag label to rename (without # prefix)
   * @param newTagLabel The new tag label (without # prefix)
   */
  public static createRenameTagEdits(
    foamTags: FoamTags,
    oldTagLabel: string,
    newTagLabel: string
  ): TagEditResult {
    const tagLocations = foamTags.tags.get(oldTagLabel) ?? [];
    const workspaceEdits: WorkspaceTextEdit[] = [];

    for (const location of tagLocations) {
      const textEdit = this.createSingleTagEdit(
        location,
        oldTagLabel,
        newTagLabel
      );
      workspaceEdits.push({
        uri: location.uri,
        edit: textEdit,
      });
    }

    return {
      edits: workspaceEdits,
      totalOccurrences: tagLocations.length,
    };
  }

  private static createSingleTagEdit(
    location: Location<Tag>,
    oldTagLabel: string,
    newTagLabel: string
  ): TextEdit {
    const range = location.range;
    const rangeLength = range.end.character - range.start.character;

    const isHashtag =
      isHashtagLabel(oldTagLabel) && rangeLength === oldTagLabel.length + 1;

    const spelling = yamlSpellings(oldTagLabel).findIndex(
      written => written.length === rangeLength
    );
    const newText = isHashtag
      ? `#${newTagLabel}`
      : (yamlSpellings(newTagLabel)[spelling] ?? newTagLabel);

    return {
      range: location.range,
      newText,
    };
  }

  /**
   * @param newTagLabel The proposed new tag label (will be cleaned of # prefix)
   */
  public static validateTagRename(
    foamTags: FoamTags,
    oldTagLabel: string,
    newTagLabel: string
  ): {
    isValid: boolean;
    isMerge: boolean;
    sourceOccurrences: number;
    targetOccurrences: number;
    message?: string;
  } {
    const sourceOccurrences = foamTags.tags.get(oldTagLabel)?.length ?? 0;

    if (!foamTags.tags.has(oldTagLabel)) {
      return {
        isValid: false,
        isMerge: false,
        sourceOccurrences: 0,
        targetOccurrences: 0,
        message: `Tag "${oldTagLabel}" does not exist in the workspace.`,
      };
    }

    const cleanNewLabel = newTagLabel?.startsWith('#')
      ? newTagLabel.substring(1)
      : newTagLabel;

    if (!cleanNewLabel || cleanNewLabel.trim() === '') {
      return {
        isValid: false,
        isMerge: false,
        sourceOccurrences,
        targetOccurrences: 0,
        message: 'New tag label cannot be empty.',
      };
    }

    if (!isHashtagLabel(cleanNewLabel)) {
      return {
        isValid: false,
        isMerge: false,
        sourceOccurrences,
        targetOccurrences: 0,
        message: 'Invalid tag label.',
      };
    }

    if (cleanNewLabel === oldTagLabel) {
      return {
        isValid: false,
        isMerge: false,
        sourceOccurrences,
        targetOccurrences: sourceOccurrences,
        message: 'New tag name is the same as the current name.',
      };
    }

    const targetOccurrences = foamTags.tags.get(cleanNewLabel)?.length ?? 0;
    const isMerge = foamTags.tags.has(cleanNewLabel);

    return {
      isValid: true,
      isMerge: isMerge,
      sourceOccurrences,
      targetOccurrences,
      message: isMerge
        ? `This will merge "${oldTagLabel}" (${sourceOccurrences} occurrence${
            sourceOccurrences !== 1 ? 's' : ''
          }) into "${cleanNewLabel}" (${targetOccurrences} occurrence${
            targetOccurrences !== 1 ? 's' : ''
          })`
        : undefined,
    };
  }

  public static findChildTags(foamTags: FoamTags, parentTag: string): string[] {
    const childTags: string[] = [];
    const parentPrefix = parentTag + '/';

    for (const [tagLabel] of foamTags.tags) {
      if (tagLabel.startsWith(parentPrefix)) {
        childTags.push(tagLabel);
      }
    }

    return childTags.sort();
  }

  /**
   * @param oldParentTag The current parent tag label (without # prefix)
   * @param newParentTag The new parent tag label (without # prefix)
   */
  public static createHierarchicalRenameEdits(
    foamTags: FoamTags,
    oldParentTag: string,
    newParentTag: string
  ): TagEditResult {
    const allEdits: WorkspaceTextEdit[] = [];
    let totalOccurrences = 0;

    const parentResult = this.createRenameTagEdits(
      foamTags,
      oldParentTag,
      newParentTag
    );
    allEdits.push(...parentResult.edits);
    totalOccurrences += parentResult.totalOccurrences;

    const childTags = this.findChildTags(foamTags, oldParentTag);
    for (const childTag of childTags) {
      const newChildTag =
        newParentTag + '/' + childTag.slice(oldParentTag.length + 1);
      const childResult = this.createRenameTagEdits(
        foamTags,
        childTag,
        newChildTag
      );
      allEdits.push(...childResult.edits);
      totalOccurrences += childResult.totalOccurrences;
    }

    return {
      edits: allEdits,
      totalOccurrences,
    };
  }

  public static getTagAtPosition(
    foamTags: FoamTags,
    uri: URI,
    position: Position
  ): string | undefined {
    for (const [tagLabel, locations] of foamTags.tags) {
      for (const location of locations) {
        if (!location.uri.isEqual(uri)) {
          continue;
        }
        if (Range.containsPosition(location.range, position)) {
          return tagLabel;
        }
      }
    }

    return undefined;
  }
}

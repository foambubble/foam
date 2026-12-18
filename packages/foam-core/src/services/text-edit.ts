import { Position } from '../model/position';
import { Range } from '../model/range';
import { URI } from '../model/uri';

export interface TextEdit {
  range: Range;
  newText: string;
}

export abstract class TextEdit {
  public static apply(text: string, textEdit: TextEdit): string;

  /**
   * Every range refers to `text` as given. Identical edits apply once, an
   * edit inside another's range is dropped, and edits whose ranges partially
   * overlap throw.
   */
  public static apply(text: string, textEdits: TextEdit[]): string;

  public static apply(
    text: string,
    textEditOrEdits: TextEdit | TextEdit[]
  ): string {
    if (Array.isArray(textEditOrEdits)) {
      const seen = new Set<string>();
      const uniqueEdits = textEditOrEdits.filter(edit => {
        const key = `${Range.toString(edit.range)}|${edit.newText}`;
        if (seen.has(key)) {
          return false;
        }
        seen.add(key);
        return true;
      });
      const independentEdits = uniqueEdits.filter(
        (edit, i) =>
          !uniqueEdits.some(
            (other, j) =>
              j !== i &&
              !Range.isEqual(edit.range, other.range) &&
              Range.containsRange(other.range, edit.range)
          )
      );
      const sortedEdits = independentEdits.sort((a, b) =>
        Position.compareTo(b.range.start, a.range.start)
      );
      for (let i = 0; i < sortedEdits.length - 1; i++) {
        if (
          Position.isBefore(
            sortedEdits[i].range.start,
            sortedEdits[i + 1].range.end
          )
        ) {
          throw new Error(
            `Cannot apply overlapping text edits: ${Range.toString(
              sortedEdits[i + 1].range
            )} overlaps ${Range.toString(sortedEdits[i].range)}`
          );
        }
      }
      let result = text;
      for (const textEdit of sortedEdits) {
        result = this.apply(result, textEdit);
      }
      return result;
    }

    const textEdit = textEditOrEdits;
    const characters = text.split('');
    const startOffset = getOffset(text, textEdit.range.start);
    const endOffset = getOffset(text, textEdit.range.end);
    const deleteCount = endOffset - startOffset;

    const textToAppend = `${textEdit.newText}`;
    characters.splice(startOffset, deleteCount, textToAppend);
    return characters.join('');
  }
}

const getOffset = (text: string, position: Position): number => {
  let lineStart = 0;
  for (let line = 0; line < position.line; line++) {
    const lineBreak = text.indexOf('\n', lineStart);
    if (lineBreak === -1) {
      return text.length;
    }
    lineStart = lineBreak + 1;
  }
  let lineEnd = text.indexOf('\n', lineStart);
  if (lineEnd === -1) {
    lineEnd = text.length;
  } else if (text[lineEnd - 1] === '\r') {
    lineEnd--;
  }
  return Math.min(lineStart + position.character, lineEnd);
};

export interface WorkspaceTextEdit {
  uri: URI;
  edit: TextEdit;
}

export interface WorkspaceTextEditGroup {
  uri: URI;
  edits: TextEdit[];
}

export abstract class WorkspaceTextEdit {
  /**
   * Drops duplicate edits (same file, same range, same replacement text).
   */
  public static dedupe(edits: WorkspaceTextEdit[]): WorkspaceTextEdit[] {
    const seen = new Set<string>();
    return edits.filter(({ uri, edit }) => {
      const key = `${uri.toString()}|${Range.toString(edit.range)}|${
        edit.newText
      }`;
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
  }

  public static groupByUri(
    edits: WorkspaceTextEdit[]
  ): WorkspaceTextEditGroup[] {
    const groups = new Map<string, WorkspaceTextEditGroup>();

    for (const { uri, edit } of edits) {
      const key = uri.toString();
      const group = groups.get(key);
      if (group) {
        group.edits.push(edit);
      } else {
        groups.set(key, { uri, edits: [edit] });
      }
    }

    return Array.from(groups.values());
  }
}

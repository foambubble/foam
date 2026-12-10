import { isSome } from './core';
export const HASHTAG_REGEX =
  /(?<=^|\s)#([0-9]*[\p{L}\p{Extended_Pictographic}/_-](?:[\p{L}\p{Extended_Pictographic}\p{N}/_-]|\uFE0F|\p{Emoji_Modifier})*)/gmu;
export const WORD_REGEX =
  /(?<=^|\s)([0-9]*[\p{L}\p{Extended_Pictographic}/_-](?:[\p{L}\p{Extended_Pictographic}\p{N}/_-]|\uFE0F|\p{Emoji_Modifier})*)/gmu;

export const extractHashtags = (
  text: string
): Array<{ label: string; offset: number }> => {
  return isSome(text)
    ? Array.from(text.matchAll(HASHTAG_REGEX)).map(m => ({
        label: m[1],
        offset: m.index!,
      }))
    : [];
};

/**
 * The tags a note's `tags` property names: those of a text, separated by
 * commas, by whitespace or by both, or those of each text in a list. A value
 * that is not text, such as a number, names none.
 */
export const extractTagsFromProp = (prop: unknown): string[] => {
  const text = (Array.isArray(prop) ? prop : [prop])
    .filter((item): item is string => typeof item === 'string')
    .join(' ')
    .replace(/,/g, ' ');
  return Array.from(text.matchAll(WORD_REGEX)).map(m => m[1]);
};

import { parse as parseYAML } from 'yaml';
import { isSome } from './core';
export const HASHTAG_REGEX =
  /(?<=^|\s)#([0-9]*[\p{L}\p{Extended_Pictographic}/_-](?:[\p{L}\p{Extended_Pictographic}\p{N}/_-]|\uFE0F|\p{Emoji_Modifier})*)/gmu;
const WORD_REGEX =
  /(?<=^|\s)(?!#)(?=\S*[\p{L}\p{Extended_Pictographic}/_-])\S+/gu;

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

/** Whether `label` after a `#` in a note's text is read as that whole tag. */
export const isHashtagLabel = (label: string): boolean =>
  extractHashtags(`#${label}`)[0]?.label === label;

/** `label` as YAML writes it without quotes, in single and in double ones. */
export const yamlSpellings = (label: string): string[] => [
  label,
  label.replace(/'/g, "''"),
  JSON.stringify(label).slice(1, -1),
];

/**
 * Whether `label` can be typed as it is in a list of a note's `tags`
 * property, inside quotes or not.
 */
export const isPlainYAMLTag = (label: string): boolean => {
  if (isHashtagLabel(label)) {
    return true;
  }
  if (yamlSpellings(label).some(spelling => spelling !== label)) {
    return false;
  }
  try {
    const list = parseYAML(`[${label}]`, { logLevel: 'error' });
    return list.length === 1 && list[0] === label;
  } catch {
    return false;
  }
};

/**
 * The tags a note's `tags` property names: those of a text, separated by
 * commas, by whitespace or by both, or those of each text in a list. A tag
 * holds any other character, but does not start with `#` and has a letter, an
 * emoji, `/`, `_` or `-`. A value that is not text, such as a number, names
 * none.
 */
export const extractTagsFromProp = (prop: unknown): string[] => {
  const text = (Array.isArray(prop) ? prop : [prop])
    .filter((item): item is string => typeof item === 'string')
    .join(' ')
    .replace(/,/g, ' ');
  return Array.from(text.matchAll(WORD_REGEX)).map(m => m[0]);
};

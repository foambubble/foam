/**
 * Returns true if `query` is a subsequence of `candidate` — that is, every
 * character of `query` appears in `candidate` in the same order, but not
 * necessarily contiguously. Comparison is character-by-character on the
 * exact strings; pass already-lowercased inputs for a case-insensitive
 * check.
 */
export function isSubsequence(query: string, candidate: string): boolean {
  let qi = 0;
  for (let i = 0; i < candidate.length && qi < query.length; i++) {
    if (candidate[i] === query[qi]) qi++;
  }
  return qi === query.length;
}

// Combining Diacritical Marks: every mark that NFD splits off a Latin, Greek
// or Cyrillic letter. Other scripts use combining marks for distinct letters
// or vowels (Japanese パ/ハ, Devanagari कु/क), so those are kept.
const DIACRITICS = /[\u0300-\u036f]/g;

/**
 * Folds `text` for matching that ignores case and accents, so `cafe` matches
 * `café`. Composed (NFC) and decomposed (NFD) spellings fold the same.
 *
 * Letters that NFD does not split into a base letter and an accent are kept
 * as they are, so `ł` does not match `l`, nor `ø` `o`, `đ` `d`, `æ` `ae` or
 * `ß` `ss`.
 */
export function foldForMatching(text: string): string {
  return text
    .normalize('NFD')
    .replace(DIACRITICS, '')
    .normalize('NFC')
    .toLowerCase();
}

/**
 * `text` followed by its folded form when folding changes more than its case,
 * otherwise `text` as it is.
 */
export function withFoldedForm(text: string): string {
  const folded = foldForMatching(text);
  return folded === text.toLowerCase() ? text : `${text} ${folded}`;
}

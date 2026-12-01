/**
 * Returns true if `query` is a subsequence of `candidate` — that is, every
 * character of `query` appears in `candidate` in the same order, but not
 * necessarily contiguously. Comparison is character-by-character on the
 * exact strings; pass already-lowercased inputs for a case-insensitive
 * check.
 *
 * This is the matching style VS Code uses for its symbol search and is
 * useful for fuzzy-find UX where users type a few distinctive characters
 * rather than full substrings.
 *
 * Examples (lowercased):
 *   isSubsequence('alt', 'alternative')   // true  (a-l-t in order)
 *   isSubsequence('cmpy', 'contemporary') // true  (c-m-p-y in order)
 *   isSubsequence('sotn', 'notes')        // false (n-o-t-e-s, wrong order)
 *   isSubsequence('', 'anything')         // true  (empty query trivially matches)
 *
 * Time complexity is O(|candidate|): the function scans `candidate` once
 * and advances through `query` only on a match.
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
 * `café`: decomposes it, drops the accents, recomposes what is left and
 * lowercases it. Composed (NFC) and decomposed (NFD) spellings fold the same.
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
 * `text` followed by its folded form, when folding changes more than its
 * case. A matcher that only ignores case then also finds `text` typed
 * without accents, while text that has none stays as it is.
 */
export function withFoldedForm(text: string): string {
  const folded = foldForMatching(text);
  return folded === text.toLowerCase() ? text : `${text} ${folded}`;
}

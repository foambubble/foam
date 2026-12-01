import { foldForMatching, isSubsequence, withFoldedForm } from './string';

describe('isSubsequence', () => {
  it('returns true when every query char appears in order', () => {
    expect(isSubsequence('alt', 'alternative')).toBe(true);
    expect(isSubsequence('cmpy', 'contemporary')).toBe(true);
    expect(isSubsequence('abc', 'abc')).toBe(true);
  });

  it('returns true when query equals candidate', () => {
    expect(isSubsequence('hello', 'hello')).toBe(true);
  });

  it('returns false when characters appear out of order', () => {
    expect(isSubsequence('sotn', 'notes')).toBe(false);
    expect(isSubsequence('cba', 'abc')).toBe(false);
  });

  it('returns false when a character is missing', () => {
    expect(isSubsequence('xyz', 'abc')).toBe(false);
    expect(isSubsequence('alts', 'alternative')).toBe(false);
  });

  it('treats empty query as a trivial match', () => {
    expect(isSubsequence('', 'anything')).toBe(true);
    expect(isSubsequence('', '')).toBe(true);
  });

  it('returns false when candidate is empty and query is not', () => {
    expect(isSubsequence('a', '')).toBe(false);
  });

  it('is case-sensitive (callers lowercase if needed)', () => {
    expect(isSubsequence('alt', 'Alternative')).toBe(false);
    expect(isSubsequence('Alt', 'Alternative')).toBe(true);
  });
});

describe('foldForMatching', () => {
  it('drops accents and lowercases', () => {
    expect(foldForMatching('café')).toBe('cafe');
    expect(foldForMatching('naïve')).toBe('naive');
    expect(foldForMatching('Ångström')).toBe('angstrom');
    expect(foldForMatching('Việt Nam')).toBe('viet nam');
  });

  it('keeps letters that have no decomposition, such as ł', () => {
    expect(foldForMatching('Łódź')).toBe('łodz');
    expect(foldForMatching('Øre')).toBe('øre');
    expect(foldForMatching('Straße')).toBe('straße');
  });

  it('folds text that is already decomposed (NFD) like composed text', () => {
    const decomposed = 'café';
    expect(decomposed).not.toBe('café');
    expect(foldForMatching(decomposed)).toBe('cafe');
  });

  it('leaves Chinese, Japanese and Korean text unchanged', () => {
    expect(foldForMatching('東京')).toBe('東京');
    expect(foldForMatching('がっこう')).toBe('がっこう');
    expect(foldForMatching('パン')).toBe('パン');
    expect(foldForMatching('한국어')).toBe('한국어');
  });

  it('keeps the vowel signs of Indic scripts', () => {
    expect(foldForMatching('कुल')).toBe('कुल');
    expect(foldForMatching('काल')).toBe('काल');
  });
});

describe('withFoldedForm', () => {
  it('follows text that has accents with its folded form', () => {
    expect(withFoldedForm('Café crème')).toBe('Café crème cafe creme');
  });

  it('returns text without accents as it is, whatever its case', () => {
    expect(withFoldedForm('Plain Note')).toBe('Plain Note');
    expect(withFoldedForm('東京')).toBe('東京');
  });
});

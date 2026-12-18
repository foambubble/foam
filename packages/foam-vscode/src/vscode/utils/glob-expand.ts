/** Expands every non-nested `{a,b}` group: `f{1,2}.txt` gives `f1.txt`, `f2.txt`. */
export function expandAlternateGroups(pattern: string): string[] {
  const match = pattern.match(/^(.*)\{([^{}]+)\}(.*)$/);
  if (!match) {
    return [pattern];
  }
  const [_, prefix, alternates, suffix] = match;
  return alternates
    .split(',')
    .flatMap(alt => expandAlternateGroups(`${prefix}${alt}${suffix}`));
}

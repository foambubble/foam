import { GitignoreFile, GlobMatcher as CoreGlobMatcher, URI } from '@foam/core';

export class GlobMatcher extends CoreGlobMatcher {
  constructor(
    include: string[] = ['**/*'],
    exclude: string[] = [],
    rootDir: URI,
    gitignore: GitignoreFile[] = []
  ) {
    super([{ uri: rootDir, include, exclude, gitignore }]);
  }
}

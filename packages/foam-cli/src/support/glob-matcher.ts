import { GlobMatcher as CoreGlobMatcher, URI } from '@foam/core';

export class GlobMatcher extends CoreGlobMatcher {
  constructor(
    include: string[] = ['**/*'],
    exclude: string[] = [],
    rootDir: URI
  ) {
    super([{ uri: rootDir, include, exclude }]);
  }
}

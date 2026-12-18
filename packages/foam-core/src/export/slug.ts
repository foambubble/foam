/**
 * Slugifies `segment` into a URL path segment of lowercase ASCII letters,
 * digits and dashes. A `/` becomes a dash like any other character.
 */
export const slugifyUrlSegment = (segment: string): string =>
  segment
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

export interface SlugifyUrlPathOptions {
  /**
   * Keeps the last segment's extension, lowercased, instead of turning its
   * dot into a dash.
   */
  preserveExtension?: boolean;
}

/**
 * Slugifies each `/`-separated segment of `path` with
 * {@link slugifyUrlSegment}, dropping the segments that end up empty.
 */
export const slugifyUrlPath = (
  path: string,
  options: SlugifyUrlPathOptions = {}
): string => {
  const segments = path.split('/').filter(Boolean);
  if (segments.length === 0) return '';

  if (!options.preserveExtension) {
    return segments.map(slugifyUrlSegment).filter(Boolean).join('/');
  }

  const filename = segments[segments.length - 1];
  const lastDot = filename.lastIndexOf('.');
  const stem = lastDot >= 0 ? filename.slice(0, lastDot) : filename;
  const ext = lastDot >= 0 ? filename.slice(lastDot) : '';
  const slugDirs = segments.slice(0, -1).map(slugifyUrlSegment);
  const slugFilename = slugifyUrlSegment(stem) + ext.toLowerCase();
  return [...slugDirs, slugFilename].filter(Boolean).join('/');
};

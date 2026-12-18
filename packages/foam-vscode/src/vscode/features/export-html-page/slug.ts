import { URI, toSlug } from '@foam/core';

/**
 * A CSS-id-safe slug of the note's path without its extension, taken relative
 * to `basePath` when the path is under it.
 */
export function slugForUri(uri: URI, basePath?: string): string {
  const path = stripBase(uri.path, basePath);
  const stripped = path.replace(/\.[^./]+$/, '').replace(/^\//, '');
  return toSlug(stripped.replace(/\//g, '-'));
}

function stripBase(path: string, base: string | undefined): string {
  if (!base) return path;
  const baseWithSlash = base.endsWith('/') ? base : base + '/';
  if (path.startsWith(baseWithSlash)) return path.slice(baseWithSlash.length);
  if (path === base) {
    const lastSlash = path.lastIndexOf('/');
    return lastSlash === -1 ? path : path.slice(lastSlash + 1);
  }
  return path;
}

/**
 * The deepest directory containing every URI in `uris`, without a trailing
 * `/`. Empty string when there's no common prefix or `uris` is empty.
 */
export function commonPathBase(uris: URI[]): string {
  if (uris.length === 0) return '';
  if (uris.length === 1) {
    const path = uris[0].path;
    const lastSlash = path.lastIndexOf('/');
    return lastSlash === -1 ? '' : path.slice(0, lastSlash);
  }
  const paths = uris.map(u => u.path);
  let prefix = paths[0];
  for (let i = 1; i < paths.length; i++) {
    while (!paths[i].startsWith(prefix)) {
      prefix = prefix.slice(0, -1);
      if (prefix === '') return '';
    }
  }
  const lastSlash = prefix.lastIndexOf('/');
  return lastSlash === -1 ? '' : prefix.slice(0, lastSlash);
}

import { AttachmentResourceProvider } from '@foam/core';

/**
 * A recursive glob for files with any of `extensions`, which may start with a
 * dot. With no extensions it matches every file.
 */
export function buildWatchGlob(extensions: string[]): string {
  const normalized = Array.from(
    new Set(
      extensions.map(e => e.replace(/^\./, '').trim()).filter(e => e.length > 0)
    )
  );

  if (normalized.length === 0) {
    return '**/*';
  }
  if (normalized.length === 1) {
    return `**/*.${normalized[0]}`;
  }
  return `**/*.{${normalized.join(',')}}`;
}

export function buildWorkspaceWatchGlob(
  notesExtensions: string[],
  attachmentProvider: AttachmentResourceProvider
): string {
  return buildWatchGlob([
    ...notesExtensions,
    ...attachmentProvider.attachmentExtensions,
  ]);
}

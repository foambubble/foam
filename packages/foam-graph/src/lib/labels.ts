export const DEFAULT_LABEL_MAX_LENGTH = 24;

/**
 * A maxLength of 0 or less disables truncation.
 */
export function truncateLabel(label: string, maxLength: number): string {
  if (maxLength > 0 && label.length > maxLength) {
    return label.substring(0, maxLength).concat('...');
  }
  return label;
}

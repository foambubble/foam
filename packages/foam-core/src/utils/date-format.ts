const DATEFORMAT_NAMED_MASKS: Record<string, string> = {
  default: 'ddd MMM DD YYYY HH:mm:ss',
  isoDate: 'YYYY-MM-DD',
  shortDate: 'M/D/YY',
  paddedShortDate: 'MM/DD/YYYY',
  mediumDate: 'MMM D, YYYY',
  longDate: 'MMMM D, YYYY',
  fullDate: 'dddd, MMMM D, YYYY',
};

const DATEFORMAT_TOKENS =
  /"[^"]*"|'[^']*'|yyyy|yy|mmmm|mmm|mm|m|dddd|ddd|dd|d|MM|M|TT|tt|WW|W/g;

/**
 * Converts a dateformat-library format string, or one of its named masks, to
 * a dayjs format string. A result with the ISO week tokens `W` or `WW` needs
 * dayjs's isoWeek and advancedFormat plugins loaded to format.
 */
export function convertDateformatToDayjs(format: string): string {
  if (DATEFORMAT_NAMED_MASKS[format]) {
    return DATEFORMAT_NAMED_MASKS[format];
  }
  return format.replace(DATEFORMAT_TOKENS, token => {
    if (token.startsWith('"') || token.startsWith("'")) {
      const text = token.slice(1, -1);
      return text === '' ? '' : `[${text}]`;
    }
    switch (token) {
      case 'yyyy':
        return 'YYYY';
      case 'yy':
        return 'YY';
      case 'mmmm':
        return 'MMMM';
      case 'mmm':
        return 'MMM';
      case 'mm':
        return 'MM';
      case 'm':
        return 'M';
      case 'dddd':
        return 'dddd';
      case 'ddd':
        return 'ddd';
      case 'dd':
        return 'DD';
      case 'd':
        return 'D';
      case 'MM':
        return 'mm';
      case 'M':
        return 'm';
      case 'TT':
        return 'A';
      case 'tt':
        return 'a';
      case 'WW':
        return 'WW';
      case 'W':
        return 'W';
      default:
        return token;
    }
  });
}

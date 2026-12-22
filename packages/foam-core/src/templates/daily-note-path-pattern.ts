import dayjs from 'dayjs';
import { SnippetParser, Text, Variable } from '../common/snippetParser';
import { calendarDate } from '../utils/date';
import { DEFAULT_FOAM_DATE_FORMAT } from './variable-resolver';

/** A date token we can both format with and read back. */
export type DateToken = 'YYYY' | 'YY' | 'MM' | 'M' | 'DD' | 'D';

export type PatternPart =
  { kind: 'literal'; text: string } | { kind: 'date'; token: DateToken };

const DATE_UNITS = ['year', 'month', 'day'] as const;

type DateUnit = (typeof DATE_UNITS)[number];

const TOKEN_UNIT: Record<DateToken, DateUnit> = {
  YYYY: 'year',
  YY: 'year',
  MM: 'month',
  M: 'month',
  DD: 'day',
  D: 'day',
};

const TOKEN_REGEX: Record<DateToken, string> = {
  YYYY: '\\d{4}',
  YY: '\\d{2}',
  MM: '\\d{2}',
  M: '\\d{1,2}',
  DD: '\\d{2}',
  D: '\\d{1,2}',
};

const VARIABLE_FORMAT = new Map<string, string>([
  ['FOAM_TITLE', 'YYYY-MM-DD'],
  ['FOAM_TITLE_SAFE', 'YYYY-MM-DD'],
  ['FOAM_SLUG', 'YYYY-MM-DD'],
  ['FOAM_DATE_YEAR', 'YYYY'],
  ['FOAM_DATE_YEAR_SHORT', 'YY'],
  ['FOAM_DATE_MONTH', 'MM'],
  ['FOAM_DATE_DATE', 'DD'],
]);

/**
 * Parses a dayjs format string into pattern parts, honouring dayjs's own
 * `[literal]` escape. Returns `undefined` for any token that is not a numeric
 * year, month or day.
 */
export function partsFromDayjsFormat(
  format: string
): PatternPart[] | undefined {
  const parts: PatternPart[] = [];
  let literal = '';
  const flushLiteral = () => {
    if (literal.length > 0) {
      parts.push({ kind: 'literal', text: literal });
      literal = '';
    }
  };

  let i = 0;
  while (i < format.length) {
    const char = format[i];
    if (char === '[') {
      const end = format.indexOf(']', i + 1);
      if (end === -1) {
        return undefined;
      }
      literal += format.slice(i + 1, end);
      i = end + 1;
      continue;
    }
    if (/[A-Za-z]/.test(char)) {
      // dayjs tokens are runs of the same letter
      let end = i;
      while (end < format.length && format[end] === char) {
        end++;
      }
      const token = format.slice(i, end);
      if (!(token in TOKEN_UNIT)) {
        return undefined;
      }
      flushLiteral();
      parts.push({ kind: 'date', token: token as DateToken });
      i = end;
      continue;
    }
    literal += char;
    i++;
  }
  flushLiteral();
  return parts;
}

type FilepathPart = PatternPart | { kind: 'unreadable' };

function filepathParts(filepath: string): FilepathPart[] {
  const snippet = new SnippetParser().parse(filepath, false, false);
  return snippet.children.flatMap((marker): FilepathPart[] => {
    if (marker instanceof Text) {
      return [{ kind: 'literal', text: marker.value }];
    }
    const expanded = marker instanceof Variable && expandVariable(marker);
    return expanded || [{ kind: 'unreadable' }];
  });
}

function isReadable(parts: FilepathPart[]): parts is PatternPart[] {
  return parts.every(part => part.kind !== 'unreadable');
}

/**
 * Parses a template's `foam_template.filepath` into pattern parts, reading
 * `$FOAM_DATE_YEAR`, `${FOAM_DATE_YEAR}` and `${FOAM_DATE_FORMAT:YYYY-MM-DD}`
 * the way resolution reads them.
 */
export function partsFromTemplateFilepath(
  filepath: string
): PatternPart[] | undefined {
  const parts = filepathParts(filepath);
  return isReadable(parts) ? parts : undefined;
}

function spellsOutDay(parts: FilepathPart[]): boolean {
  const units = parts.flatMap(part =>
    part.kind === 'date' ? [TOKEN_UNIT[part.token]] : []
  );
  return DATE_UNITS.every(unit => units.includes(unit));
}

/**
 * The shortest ending of a template's `filepath`, over whole folders, that
 * spells out the year, month and day, without `defaultExtension`: all a link
 * to a daily note needs to tell its day. `undefined` when no ending spells
 * them out in numbers, or the shortest holds a variable that can't be read
 * back; the folders before it may.
 */
export function namePartsFromTemplateFilepath(
  filepath: string,
  defaultExtension: string
): PatternPart[] | undefined {
  const segments: FilepathPart[][] = [[]];
  for (const part of filepathParts(filepath)) {
    if (part.kind !== 'literal') {
      segments[segments.length - 1].push(part);
      continue;
    }
    part.text.split('/').forEach((text, index) => {
      if (index > 0) {
        segments.push([]);
      }
      segments[segments.length - 1].push({ kind: 'literal', text });
    });
  }
  const file = segments[segments.length - 1];
  const end = file[file.length - 1];
  if (end?.kind === 'literal' && end.text.endsWith(defaultExtension)) {
    file[file.length - 1] = {
      kind: 'literal',
      text: end.text.slice(0, end.text.length - defaultExtension.length),
    };
  }

  for (let start = segments.length - 1; start >= 0; start--) {
    const name = segments
      .slice(start)
      .flatMap((segment, index): FilepathPart[] =>
        index === 0 ? segment : [{ kind: 'literal', text: '/' }, ...segment]
      )
      .filter(part => part.kind !== 'literal' || part.text !== '');
    if (spellsOutDay(name)) {
      return isReadable(name) ? name : undefined;
    }
  }
  return undefined;
}

/** What `parts` read for `date`, written as their variables write it. */
export function formatPattern(parts: PatternPart[], date: Date): string {
  return parts
    .map(part =>
      part.kind === 'literal' ? part.text : dayjs(date).format(part.token)
    )
    .join('');
}

function expandVariable(variable: Variable): PatternPart[] | undefined {
  if (variable.name === 'FOAM_DATE_FORMAT') {
    const format = variable.children.map(child => child.toString()).join('');
    return partsFromDayjsFormat(format || DEFAULT_FOAM_DATE_FORMAT);
  }
  const format = VARIABLE_FORMAT.get(variable.name);
  return format ? partsFromDayjsFormat(format) : undefined;
}

/**
 * Turns pattern parts into a function that reads a date back out of a
 * workspace-relative path, or `undefined` when the pattern cannot name a day.
 * An absolute pattern matches the whole path; a relative one matches its end,
 * on a `/` boundary.
 */
export function dailyNotePathMatcher(
  parts: PatternPart[]
): ((path: string) => Date | undefined) | undefined {
  const groups: { unit: DateUnit; token: DateToken }[] = [];
  let source = '';
  for (const part of parts) {
    if (part.kind === 'literal') {
      source += escapeRegex(part.text);
      continue;
    }
    groups.push({ unit: TOKEN_UNIT[part.token], token: part.token });
    source += `(${TOKEN_REGEX[part.token]})`;
  }

  if (!spellsOutDay(parts)) {
    return undefined;
  }

  const isAbsolute =
    parts[0].kind === 'literal' && parts[0].text.startsWith('/');
  const regex = new RegExp(isAbsolute ? `^${source}$` : `(?:^|/)${source}$`);

  return (path: string): Date | undefined => {
    const match = regex.exec(path);
    if (!match) {
      return undefined;
    }
    const values = new Map<DateUnit, number>();
    for (const [index, group] of groups.entries()) {
      const raw = Number(match[index + 1]);
      const value = group.token === 'YY' ? 2000 + raw : raw;
      if (values.has(group.unit) && values.get(group.unit) !== value) {
        return undefined;
      }
      values.set(group.unit, value);
    }
    const year = values.get('year');
    const month = values.get('month');
    const day = values.get('day');
    if (year === undefined || month === undefined || day === undefined) {
      return undefined;
    }
    return calendarDate(year, month, day);
  };
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

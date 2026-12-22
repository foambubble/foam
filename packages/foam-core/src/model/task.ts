import { MarkdownLink } from '../services/markdown-link';
import { TextEdit } from '../services/text-edit';
import { formatIsoDate, parseIsoDate } from '../utils/date';
import type { Resource, ResourceLink } from './note';
import { Position } from './position';
import { Range } from './range';

export enum TaskStatus {
  Open = 'open',
  Done = 'done',
}

/**
 * A GFM task: a list item whose checkbox has text after it on the same line,
 * as core's parser reads it. The item's first paragraph is the task's text,
 * on as many lines as it takes; nested items are tasks of their own.
 */
export interface Task {
  /** From its checkbox to the end of its text. */
  range: Range;
  status: TaskStatus;
  /**
   * What follows the checkbox and the space or tab after it, as written:
   * line breaks are `\n`, and later lines keep what starts them, such as
   * indentation or a block quote's `>`.
   */
  text: string;
}

const MARKS: Record<TaskStatus, string> = {
  [TaskStatus.Open]: ' ',
  [TaskStatus.Done]: 'x',
};

/** Which day a link puts a task on, and how a link to a day is written. */
export interface DayLinks {
  /** The day `link`, a wikilink of `resource`, is to; undefined for none. */
  read(resource: Resource, link: ResourceLink): Date | undefined;
  /**
   * The target of a link to `day`: a new one, or one that is moved to it and
   * whose target was `movedFrom`.
   */
  targetOf(day: Date, movedFrom?: string): string;
}

const ISO_DAY_LINKS: DayLinks = {
  read: (_resource, link) => {
    const { target } = MarkdownLink.analyzeLink(link);
    return parseIsoDate(target.slice(target.lastIndexOf('/') + 1));
  },
  targetOf: (day, movedFrom = '') =>
    movedFrom.slice(0, movedFrom.lastIndexOf('/') + 1) + formatIsoDate(day),
};

export abstract class Task {
  /**
   * The edit that gives `task` the `status`: the mark in its checkbox. None
   * when it already has it, whatever case its `x` is.
   */
  static createStatusEdits(task: Task, status: TaskStatus): TextEdit[] {
    if (task.status === status) {
      return [];
    }
    const { line, character } = task.range.start;
    return [
      {
        range: Range.create(line, character + 1, line, character + 2),
        newText: MARKS[status],
      },
    ];
  }

  /**
   * The links in `task`'s text, on every line it takes, of every kind, in the
   * order written. `resource` is the note the task is in.
   */
  static getLinks(resource: Resource, task: Task): ResourceLink[] {
    return resource.links.filter(link =>
      Range.containsRange(task.range, link.range)
    );
  }

  /**
   * The days of {@link Task.getDayLinks}, each once, in the order written.
   * `resource` is the note the task is in, and `dayLinks` how it names days.
   */
  static getDays(
    resource: Resource,
    task: Task,
    dayLinks: DayLinks = ISO_DAY_LINKS
  ): Date[] {
    const days = Task.getDayLinks(resource, task, dayLinks).map(
      ({ day }) => day
    );
    return [...new Map(days.map(day => [day.getTime(), day])).values()];
  }

  /**
   * The links `task` has to a day, in the order written, each with its day
   * at local midnight: wikilinks, not embeds, that `dayLinks` reads as a day,
   * by default those whose target's last segment is a date that exists, as
   * `YYYY-MM-DD`. `resource` is the note the task is in.
   */
  static getDayLinks(
    resource: Resource,
    task: Task,
    dayLinks: DayLinks = ISO_DAY_LINKS
  ): { link: ResourceLink; day: Date }[] {
    return Task.getLinks(resource, task).flatMap(link => {
      if (link.type !== 'wikilink' || link.isEmbed) {
        return [];
      }
      const day = dayLinks.read(resource, link);
      return day === undefined ? [] : [{ link, day }];
    });
  }

  /**
   * The edits that move `task` from day `from` to day `to`, either null for
   * no day; days compare by date, in local time. Its links to `from` move to
   * `to`: a link's target becomes `to`'s target by `dayLinks`, by default
   * `YYYY-MM-DD` after the folder it had; its section stays, and its alias
   * moves when it is the day as `YYYY-MM-DD`, or the link's target. When it
   * links no `from`, a link to `to`'s target is appended after its text. When
   * it already links `to`, or `to` is null, its links to `from` go instead:
   * one that ends its line with the spaces before it, and with its line when
   * nothing else is left on it, any other with the space after it. None when
   * the task stays as it is, or when removing would leave it no text and so no
   * task. `resource` is the note the task is in.
   */
  static createScheduleEdits(
    resource: Resource,
    task: Task,
    from: Date | null,
    to: Date | null,
    dayLinks: DayLinks = ISO_DAY_LINKS
  ): TextEdit[] {
    const fromDay = from === null ? null : formatIsoDate(from);
    const toDay = to === null ? null : formatIsoDate(to);
    if (fromDay === toDay) {
      return [];
    }
    const links = Task.getDayLinks(resource, task, dayLinks).map(
      ({ link, day }) => ({ link, day: formatIsoDate(day) })
    );
    const linksFrom = links.filter(({ day }) => day === fromDay);
    if (to === null || links.some(({ day }) => day === toDay)) {
      return removeLinks(
        task,
        linksFrom.map(({ link }) => link)
      );
    }
    if (linksFrom.length === 0) {
      const end = positionIn(task, trailingStart(task.text));
      return [
        {
          range: Range.createFromPosition(end),
          newText: ` [[${dayLinks.targetOf(to)}]]`,
        },
      ];
    }
    return linksFrom.map(({ link, day }) => {
      const { target, alias } = MarkdownLink.analyzeLink(link);
      const newTarget = dayLinks.targetOf(to, target);
      return MarkdownLink.createUpdateLinkEdit(link, {
        target: newTarget,
        alias:
          alias === day
            ? formatIsoDate(to)
            : alias === target
              ? newTarget
              : alias,
      });
    });
  }
}

function removeLinks(task: Task, links: ResourceLink[]): TextEdit[] {
  if (links.length === 0) {
    return [];
  }
  const before = task.text;
  let after = before;
  for (const link of [...links].reverse()) {
    after = withoutRange(
      after,
      offsetIn(task, link.range.start),
      offsetIn(task, link.range.end)
    );
  }
  if (!/[^ \t\n]/.test(after)) {
    return [];
  }
  let start = 0;
  while (start < after.length && before[start] === after[start]) {
    start++;
  }
  let end = 0;
  while (
    end < after.length - start &&
    before[before.length - 1 - end] === after[after.length - 1 - end]
  ) {
    end++;
  }
  return [
    {
      range: Range.createFromPosition(
        positionIn(task, start),
        positionIn(task, before.length - end)
      ),
      newText: after.slice(start, after.length - end),
    },
  ];
}

function textStart(task: Task): Position {
  return Position.create(task.range.start.line, task.range.start.character + 4);
}

function offsetIn(task: Task, position: Position): number {
  const lines = task.text.split('\n');
  const first = textStart(task);
  let offset = 0;
  for (let line = first.line; line < position.line; line++) {
    offset += lines[line - first.line].length + 1;
  }
  return (
    offset +
    position.character -
    (position.line === first.line ? first.character : 0)
  );
}

function positionIn(task: Task, offset: number): Position {
  const lines = task.text.split('\n');
  const first = textStart(task);
  let line = 0;
  while (line < lines.length - 1 && offset > lines[line].length) {
    offset -= lines[line].length + 1;
    line++;
  }
  return Position.create(
    first.line + line,
    (line === 0 ? first.character : 0) + offset
  );
}

function trailingStart(text: string): number {
  let start = text.length;
  while (start > 0 && (text[start - 1] === ' ' || text[start - 1] === '\t')) {
    start--;
  }
  return start;
}

function withoutRange(text: string, start: number, end: number): string {
  const after = text.slice(end);
  const lineBreak = after.indexOf('\n');
  const restOfLine = lineBreak === -1 ? after : after.slice(0, lineBreak);
  if (trailingStart(restOfLine) !== 0) {
    return text.slice(0, start) + after.replace(/^ /, '');
  }
  const before = text.slice(0, start);
  const kept = before.slice(0, trailingStart(before));
  return kept.endsWith('\n')
    ? kept.slice(0, -1) + after.slice(restOfLine.length)
    : kept + after;
}

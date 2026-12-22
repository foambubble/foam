import {
  createNoteFromMarkdown,
  createTestNote,
  createTestWorkspace,
  dayLinksNamedBy,
} from '../../test/test-utils';
import { DayLinks, Task } from '../model/task';
import { URI } from '../model/uri';
import { TextEdit } from '../services/text-edit';
import { formatIsoDate } from '../utils/date';
import { dailyNoteDayLinks } from './daily-note-day-links';
import { Template } from './note-creation-types';

const DASH =
  '/journal/${FOAM_DATE_YEAR}-${FOAM_DATE_MONTH}-${FOAM_DATE_DATE}-daily.md';
const FOLDERS = '/journal/$FOAM_DATE_YEAR/$FOAM_DATE_MONTH/$FOAM_DATE_DATE.md';
const DEC_20 = new Date(2026, 11, 20);
const DEC_22 = new Date(2026, 11, 22);

const workspaceWith = (...paths: string[]) => {
  const workspace = createTestWorkspace([URI.file('/workspace')]);
  for (const path of paths) {
    workspace.set(createTestNote({ uri: path }));
  }
  return workspace;
};

/** The days, as `YYYY-MM-DD`, of the first task in `content`. */
const daysLinked = (dayLinks: DayLinks, content: string) => {
  const note = createNoteFromMarkdown('/workspace/projects/note.md', content);
  return Task.getDays(note, note.tasks[0], dayLinks).map(formatIsoDate);
};

describe('dailyNoteDayLinks', () => {
  it('puts a task on the day of the daily note its link leads to, however short the link', () => {
    const withNote = dayLinksNamedBy(
      FOLDERS,
      workspaceWith('/workspace/journal/2026/12/20.md')
    );
    const withoutNote = dayLinksNamedBy(FOLDERS, workspaceWith());

    for (const task of ['- [ ] a [[20]]', '- [ ] a [[12/20]]']) {
      expect(daysLinked(withNote, task)).toEqual(['2026-12-20']);
      expect(daysLinked(withoutNote, task)).toEqual([]);
    }
  });

  it("puts a task on a day whose note doesn't exist yet when its link names it as the template does, or as YYYY-MM-DD", () => {
    const dayLinks = dayLinksNamedBy(DASH, workspaceWith());

    expect(
      daysLinked(
        dayLinks,
        '- [ ] a [[2026-12-20-daily]] [[2026-12-21]] [[2026-12-22-weekly]]'
      )
    ).toEqual(['2026-12-20', '2026-12-21']);
  });

  it("links a day as the template names it, or by its note's identifier when that is longer", () => {
    expect(dayLinksNamedBy(DASH, workspaceWith()).targetOf(DEC_22)).toBe(
      '2026-12-22-daily'
    );
    expect(
      dayLinksNamedBy(
        DASH,
        workspaceWith(
          '/workspace/journal/2026-12-22-daily.md',
          '/workspace/archive/2026-12-22-daily.md'
        )
      ).targetOf(DEC_22)
    ).toBe('journal/2026-12-22-daily');
    expect(
      dayLinksNamedBy(
        FOLDERS,
        workspaceWith('/workspace/journal/2026/12/22.md')
      ).targetOf(DEC_22)
    ).toBe('2026/12/22');
    expect(
      dayLinksNamedBy(
        FOLDERS,
        workspaceWith(
          '/workspace/journal/2026/12/22.md',
          '/workspace/archive/2026/12/22.md'
        )
      ).targetOf(DEC_22)
    ).toBe('journal/2026/12/22');
  });

  it.each<[string, Template | undefined]>([
    ['no template', undefined],
    [
      'a template without filepath',
      { type: 'markdown', content: '', metadata: new Map() },
    ],
  ])(
    "links a day as YYYY-MM-DD, or by its note's identifier when that is longer, for %s",
    (_, template) => {
      expect(
        dailyNoteDayLinks(workspaceWith(), template).targetOf(DEC_22)
      ).toBe('2026-12-22');
      expect(
        dailyNoteDayLinks(
          workspaceWith(
            '/workspace/journal/2026-12-22.md',
            '/workspace/archive/2026-12-22.md'
          ),
          template
        ).targetOf(DEC_22)
      ).toBe('journal/2026-12-22');
    }
  );

  it('links a day as YYYY-MM-DD, whatever notes end the same way, when the template does not tell how it names days', () => {
    const workspace = workspaceWith(
      '/workspace/journal/2026-12-22.md',
      '/workspace/archive/2026-12-22.md'
    );
    const javascript = dailyNoteDayLinks(workspace, {
      type: 'javascript',
      createNote: async () => ({ filepath: 'anywhere.md', content: '' }),
    });
    const weekday = dayLinksNamedBy(
      '/journal/$FOAM_DATE_WEEK/$FOAM_DATE_DAY_NAME.md',
      workspace
    );

    expect(javascript.targetOf(DEC_22)).toBe('2026-12-22');
    expect(weekday.targetOf(DEC_22)).toBe('2026-12-22');
  });

  it('links a day as the template names it when the template places notes where Foam cannot tell they are daily notes', () => {
    expect(
      dayLinksNamedBy(
        '/journal/$FOAM_DATE_YEAR/$FOAM_DATE_MONTH-$FOAM_DATE_MONTH_NAME_SHORT/$FOAM_DATE_YEAR-$FOAM_DATE_MONTH-$FOAM_DATE_DATE-daily-note.md',
        workspaceWith(
          '/workspace/journal/2026/12-Dec/2026-12-22-daily-note.md',
          '/workspace/archive/2026-12-22-daily-note.md'
        )
      ).targetOf(DEC_22)
    ).toBe('2026-12-22-daily-note');
  });

  it("keeps the extension in a link to a day when it isn't the one Foam leaves out", () => {
    const dayLinks = dayLinksNamedBy(
      '/journal/${FOAM_DATE_YEAR}-${FOAM_DATE_MONTH}-${FOAM_DATE_DATE}.txt',
      workspaceWith()
    );

    expect(dayLinks.targetOf(DEC_22)).toBe('2026-12-22.txt');
    expect(daysLinked(dayLinks, '- [ ] a [[2026-12-22.txt]]')).toEqual([
      '2026-12-22',
    ]);
  });

  it('puts a task on the day named by a link to a note elsewhere, such as a daily note of an earlier template', () => {
    expect(
      daysLinked(
        dayLinksNamedBy(DASH, workspaceWith('/workspace/old/2026-12-20.md')),
        '- [ ] a [[2026-12-20]]'
      )
    ).toEqual(['2026-12-20']);
  });

  it("follows a link's definition to a day whose note doesn't exist yet", () => {
    expect(
      daysLinked(
        dayLinksNamedBy(DASH, workspaceWith()),
        '- [ ] a [[today]]\n\n[today]: ../journal/2026-12-20-daily.md'
      )
    ).toEqual(['2026-12-20']);
  });

  it("takes no link to a heading of a task's own daily note for a day link", () => {
    const content = '- [ ] Call Anna [[#Notes]]';
    const path = '/workspace/journal/2026-12-20-daily.md';
    const note = createNoteFromMarkdown(path, content);
    const workspace = workspaceWith();
    workspace.set(note);
    const dayLinks = dayLinksNamedBy(DASH, workspace);

    expect(Task.getDays(note, note.tasks[0], dayLinks)).toEqual([]);
    expect(
      TextEdit.apply(
        content,
        Task.createScheduleEdits(note, note.tasks[0], DEC_20, DEC_22, dayLinks)
      )
    ).toBe('- [ ] Call Anna [[#Notes]] [[2026-12-22-daily]]');
  });
});

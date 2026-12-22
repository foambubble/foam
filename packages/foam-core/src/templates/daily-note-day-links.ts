import { DayLinks } from '../model/task';
import { FoamWorkspace } from '../model/workspace';
import { MarkdownLink } from '../services/markdown-link';
import { formatIsoDate } from '../utils/date';
import { getBasename } from '../utils/path';
import { dailyNoteDayNames, dailyNotePattern } from './daily-note-location';
import { Template } from './note-creation-types';
import { dailyNoteDateMatcher } from './previous-daily-note';

/**
 * How links in `workspace` name days, by the daily-note `template`, or by the
 * default location without one. A link is to the day of the daily note it
 * leads to, or, when it leads to none, to the day its target names as
 * `template` names daily notes (see {@link dailyNoteDayNames}); a link to a
 * heading of its own note is to none. A link to a day is written as
 * `template` names it, whatever a moved one was, or as the identifier of that
 * day's daily note when that is longer. Where {@link dailyNotePattern} cannot
 * tell daily notes, only names count.
 */
export function dailyNoteDayLinks(
  workspace: FoamWorkspace,
  template: Template | undefined
): DayLinks {
  const dayOf = dailyNoteDateMatcher(workspace, dailyNotePattern(template));
  const names = dailyNoteDayNames(template, workspace.defaultExtension);
  return {
    read: (resource, link) => {
      const { target } = MarkdownLink.analyzeLink(link);
      if (target === '') {
        return undefined;
      }
      return (
        dayOf?.(workspace.resolveLink(resource, link)) ?? names.read(target)
      );
    },
    targetOf: day => {
      const name = names.nameOf(day);
      const note = workspace
        .listByIdentifier(getBasename(name))
        .find(resource => {
          const noteDay = dayOf?.(resource.uri);
          return noteDay && formatIsoDate(noteDay) === formatIsoDate(day);
        });
      const identifier = note ? workspace.getIdentifier(note.uri) : name;
      return identifier.length > name.length ? identifier : name;
    },
  };
}

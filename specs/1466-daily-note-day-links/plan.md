# Plan: Task day links follow the daily-note template, in core

## Approach

A day link is a link to a day's daily note, so reading one asks the
workspace what it leads to, and writing one asks it what identifier that
note has. The template's own naming fills the gap the workspace can't: a
link to a day whose note doesn't exist yet.

- **Reading**: `workspace.resolveLink` gives the note the link leads to, and
  `dailyNoteDateMatcher` that note's day. Where that gives none, the
  target's text is read by the template's **name pattern**: the shortest
  ending of the `filepath` that spells out the year, month and day, without
  the workspace's default extension (`/journal/$Y/$M/$D.md` gives
  `$Y/$M/$D`), else as `YYYY-MM-DD`.
- **Writing**: the name pattern formatted for the day, the shortest target
  that reads back as that day whether or not its note exists. When the
  day's note exists and its identifier (`workspace.getIdentifier`) is
  longer, because another note's path ends the same way, the identifier.

`Task`'s day methods take this as an optional `DayLinks` value, so `model/`
doesn't depend on `templates/`. The default knows no workspace, so it can't
tell whether a folder in a moved link is needed, and keeps it:
`targetOf(day, movedFrom)` is given the target the link had.

## Work breakdown

1. **Name pattern** (`templates/daily-note-path-pattern.ts`):
   `namePartsFromTemplateFilepath` and `formatPattern`.
2. **Template names** (`templates/daily-note-location.ts`):
   `dailyNoteDayNames(template, defaultExtension)`, with `read(target)` and
   `nameOf(day)`.
3. **`DayLinks`** (`model/task.ts`): `read(resource, link)` and
   `targetOf(day, movedFrom?)`, taken by `getDayLinks`, `getDays` and
   `createScheduleEdits`.
4. **Workspace day links** (`templates/daily-note-day-links.ts`):
   `dailyNoteDayLinks(workspace, template)`, exported with the `DayLinks`
   type.

## AC verification map

- AC-1 → `templates/daily-note-location.test.ts`,
  `templates/daily-note-day-links.test.ts`
- AC-2 → `templates/daily-note-location.test.ts` (names),
  `templates/daily-note-day-links.test.ts` (links leading to a note)
- AC-3 → `model/task.test.ts`, `templates/daily-note-day-links.test.ts` (the
  identifier when another note ends the same way)
- AC-4 → `model/task.test.ts`
- AC-5 → `templates/daily-note-location.test.ts`,
  `templates/daily-note-day-links.test.ts` (a note elsewhere that ends the
  same way)
- AC-6 → `templates/daily-note-location.test.ts`
- AC-7 → `templates/daily-note-day-links.test.ts`
- AC-8 → `model/task.test.ts` (the tests that pass no day links)

All under `packages/foam-core/src/`.

## Decisions

- **Resolution before the name pattern** → they disagree only for a note
  that isn't where the template puts daily notes but is named like one, and
  then the name pattern still gives the day.
- **Extensions in links** → `[[2026-12-20-daily.md]]` leads to the note when
  it exists and so is a day; it isn't one for a day whose note doesn't exist
  yet, as `[[2026-12-20.md]]` isn't today.
- **A link to a note elsewhere that is named like a daily note** → it counts
  as that day, because Foam can't tell a daily note of an earlier template
  from any other note.
- **`dailyNoteName`** stays as it is for date snippets (spec, Out of scope).

## Risks

- **A task's day depends on which notes exist**: `[[20]]` is a day only
  while it leads to a daily note. Creating another `20.md` makes the link
  ambiguous, and Foam's resolution (first by path) decides, as for any
  wikilink. Links Foam writes itself spell out the day, so they don't depend
  on it.

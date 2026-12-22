---
issue: 1466
type: feature
created: 2026-12-22
---

# Task day links follow the daily-note template, in core

## Context

`@foam/core` tells which days a task is linked to, and edits a task's line
to move it to another day. Both take a day link to be `[[YYYY-MM-DD]]`,
whatever the daily-note template says.

So where the template names daily notes `2026-12-20-daily`, or files them as
`journal/2026/12/20.md`, a task scheduled through core gets a link that
doesn't lead to that day's note, and is missing from the note's backlinks.
The link people would write by hand, `[[2026-12-20-daily]]`, gives the task
no day at all.

Here a day link is a wikilink to a day's daily note, by any identifier Foam
resolves to it, as its link completion writes them. A link to a day whose
note doesn't exist yet counts when the Markdown daily-note template names
that note that way, or when it is `YYYY-MM-DD`. So does a link so named to a
note that isn't where the template puts daily notes, such as one made under
an earlier template. The criteria use these templates' `filepath`:

- **dash**: `/journal/${FOAM_DATE_YEAR}-${FOAM_DATE_MONTH}-${FOAM_DATE_DATE}-daily.md`
- **folders**: `/journal/$FOAM_DATE_YEAR/$FOAM_DATE_MONTH/$FOAM_DATE_DATE.md`

## Acceptance criteria

- **AC-1**: Given the dash template, then `[[2026-12-20-daily]]`,
  `[[2026-12-20]]` and `[[journal/2026-12-20-daily]]` each put a task on
  2026-12-20, and `[[2026-12-20]]` does when it leads to
  `old/2026-12-20.md` too.
  _verify: unit_

- **AC-2**: Given the folders template, then `[[2026/12/20]]` and
  `[[journal/2026/12/20]]` put a task on 2026-12-20. With
  `journal/2026/12/20.md` in the workspace, `[[12/20]]` and `[[20]]` lead
  to it and put the task on 2026-12-20 too; without it, they put it on no
  day.
  _verify: unit_

- **AC-3**: Given a task with no day, when it is scheduled for 2026-12-22,
  then `[[2026-12-22-daily]]` is added after its text with the dash
  template, and `[[2026/12/22]]` with the folders template. When that day's
  note exists and a note in `archive/` ends the same way, the link is
  `[[journal/2026-12-22-daily]]` or `[[journal/2026/12/22]]`, the identifier
  Foam gives the note. An extension Foam doesn't leave out of links, such as
  `.txt`, stays in it.
  _verify: unit_

- **AC-4**: Given the dash template and a task linking 2026-12-20 as
  `[[2026-12-20-daily]]`, `[[2026-12-20]]` or
  `[[journal/2026-12-20-daily]]`, when it is moved to 2026-12-22, then the
  link becomes the one AC-3 adds, `[[2026-12-22-daily]]`. An alias that is
  the day as `YYYY-MM-DD`, or the link's target, moves with it; any other
  alias stays, and so does a section.
  _verify: unit_

- **AC-5**: Given a template whose folders can't be read back but whose
  file name spells out the date, such as the templates docs' example
  `/journal/$FOAM_DATE_YEAR/$FOAM_DATE_MONTH-$FOAM_DATE_MONTH_NAME_SHORT/$FOAM_DATE_YEAR-$FOAM_DATE_MONTH-$FOAM_DATE_DATE-daily-note.md`,
  then `[[2026-12-20-daily-note]]` puts a task on 2026-12-20, and
  scheduling a task for 2026-12-22 writes `[[2026-12-22-daily-note]]`, also
  when a note elsewhere ends the same way: Foam can't tell which is the
  daily note.
  _verify: unit_

- **AC-6**: Given no daily-note template, or a Markdown template without
  `filepath`, then days are named `YYYY-MM-DD`, as the default location
  names daily notes, and written as AC-3 says. Given a JavaScript template,
  or one whose name for the day isn't all numbers and fixed text, such as
  `/journal/$FOAM_DATE_WEEK/$FOAM_DATE_DAY_NAME.md`, or a file name that ends
  in the weekday, days are named `YYYY-MM-DD` too, and written so also when a
  note elsewhere ends the same way, as in AC-5.
  _verify: unit_

- **AC-7**: Given the dash template and a task in the daily note
  `journal/2026-12-20-daily.md`, then a link to a heading of that note,
  such as `[[#Notes]]`, is no day link, and doesn't move when the task is
  scheduled for another day.
  _verify: unit_

- **AC-8**: Given a caller of core that says nothing about how days are
  named, then links are read and written as before: `YYYY-MM-DD`, after any
  folder, and `[[journal/2026-12-20]]` moves to `[[journal/2026-12-22]]`.
  Only an alias that repeats the link's target now moves with it, as in
  AC-4.
  _verify: unit_

## Out of scope

- **Showing or scheduling tasks in VS Code, the CLI or the MCP server.**
  None of them does.
- **JavaScript daily-note templates.** A JavaScript template picks its
  path as it runs, and Foam can't run it backwards to read a link. Day
  links stay `YYYY-MM-DD` with one (AC-6).
- **Links written under an earlier template.** When the template changes,
  links in its old name stop being days; `[[YYYY-MM-DD]]` links keep
  working. Nothing rewrites them.
- **Date snippets** (`/today` and the like) keep writing what they write
  now.

## Open questions

- **Moving a link written another way.** A moved link takes the target a
  new one gets, whatever it was written as, so a folder written before the
  day goes unless it is needed to tell the note from another (AC-3, AC-4).
  The alternative is to keep each link in the form it was written.

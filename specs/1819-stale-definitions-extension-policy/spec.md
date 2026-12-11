---
issue: 1819
type: fix
created: 2026-12-11
---

# Correct link reference definitions that don't match the extension setting

## Context

`foam.edit.linkReferenceDefinitions` decides whether the wikilink reference
definitions Foam maintains carry the file extension (`[b]: b.md "B"`) or not
(`[b]: b "B"`). It drives both the `stale-definitions` lint rule and the
definitions Foam writes on save in VS Code.

The reporter of
[#1819](https://github.com/foambubble/foam/issues/1819) sets `withExtensions`
to keep links working in renderers that need the real filename, and expects
`foam lint` to be the thing that holds the workspace to it. It isn't: a
definition that already exists is matched by its label alone, so
`[b]: b "B"` under `withExtensions` is reported as neither missing nor
outdated. `foam lint --rule stale-definitions` exits `0`, `--fix` says "No
fixable issues found", and the file keeps a link that the configured policy
says is wrong. Definitions Foam adds from then on do carry the extension, so a
workspace ends up with both spellings and no way to converge short of deleting
the definitions and regenerating them. Reproduced with `foam-cli` 0.48.2 and
confirmed by reading the code; it is the same gap in VS Code, where the rule's
quick fix and the on-save update both leave such a definition alone.

This is distinct from #1722, which made the CLI pass the setting through in the
first place. The setting now arrives; what is missing is applying it to
definitions that are already in the file. The same correction applies in the
other direction — a definition carrying `.md` under `withoutExtensions` is
equally unreported today.

## Acceptance criteria

- **AC-1**: Given `withExtensions` and a note containing `[[b]]` with the
  definition `[b]: b "B"`, when `stale-definitions` checks it, then one fixable
  issue is reported for that definition.
  _verify: unit_

- **AC-2**: Given that note, when the fix is applied, then the line reads
  `[b]: b.md "B"` and the rest of the file, including any other definitions, is
  unchanged.
  _verify: unit_

- **AC-3**: Given `withoutExtensions` and a note containing `[[b]]` with the
  definition `[b]: b.md "B"`, when the fix is applied, then the line reads
  `[b]: b "B"`.
  _verify: unit_

- **AC-4**: Given a note whose definitions already match the configured
  setting, when `stale-definitions` checks it, then no issue is reported — so a
  second lint run after a fix is clean.
  _verify: unit_

- **AC-5**: Given `withExtensions` and definitions for a target whose name
  contains a space and for a wikilink with a heading fragment
  (`[[Angel note]]`, `[[b#Section]]`), when the fix is applied, then the
  corrected definitions keep the angle-bracket form and the fragment
  (`[Angel note]: <Angel note.md> "Angel note"`,
  `[b#Section]: b.md#Section "B"`).
  _verify: unit_

- **AC-6**: Given a note with a definition whose URL is an external link, a
  definition used only by a Markdown reference link (`[text][label]`), or a
  footnote definition, when the fix is applied under either setting, then those
  lines are untouched.
  _verify: unit_

- **AC-7**: Given the workspace of AC-1, when `foam lint --rule
  stale-definitions` runs, then it reports the issue and exits `2`; when it
  runs with `--fix`, then `a.md` contains `[b]: b.md "B"`.
  _verify: unit_

- **AC-8**: Given `withExtensions` and an open note with an extensionless
  definition for one of its wikilinks, when the note is saved in VS Code, then
  the definition is rewritten with the extension and no overlapping-edit error
  is raised.
  _verify: e2e_

## Out of scope

- **The `off` setting.** The rule is not registered and the generator is not
  consulted (#1722), so nothing here changes it.
- **Rewriting the title of a definition.** A definition whose URL matches the
  setting but whose title differs from the target note's title stays as it is;
  a hand-edited title survives the URL being corrected. Titles drifting from
  note titles is a separate question from the one #1819 reports, and rewriting
  them would make this fix overwrite deliberate edits.
- **A new rule, CLI flag or setting.** This is the existing
  `stale-definitions` rule enforcing the setting it is already given.
- **Migrating a workspace in bulk.** `foam lint --fix` over the workspace is
  the migration path.

## Open questions

- Correcting a definition in place means Foam now edits lines it previously
  left alone, which is only safe because a definition whose label matches one
  of the note's wikilinks is Foam's to maintain. I assumed that is the right
  boundary — the same one the rule already uses to decide what not to delete.
  Someone who hand-maintains such a definition with a deliberately different
  path (a symlink, a published URL) would see it rewritten; I'd have asked
  whether that case is worth protecting, and assumed not, since nothing in the
  issue or the tests suggests it exists.

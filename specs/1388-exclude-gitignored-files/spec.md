---
issue: 1388
type: feature
created: 2026-12-19
---

# Keep gitignored files out of Foam

## Context

[#1388](https://github.com/foambubble/foam/issues/1388) asks Foam to skip
the files a project's `.gitignore` lists. The reporter keeps notes in a code
repository, and the Markdown files inside its Python virtual environment
showed up in the graph and in link completion. That example is covered
already: since May, `foam.files.exclude` leaves out virtual environments,
`node_modules`, `dist`, `build` and other common tool folders by default. Two
gaps remain. Any folder a project ignores that the defaults don't list (a
`generated/` docs folder, a tool's cache) still reaches Foam unless the user
copies it into `foam.files.exclude`. And `foam.files.exclude` is an array
setting, so adding a single pattern of your own replaces every default.

The `.gitignore` already lists those folders, so Foam should be able to read
it. It can't do so for everyone: a commenter on the issue keeps personal
notes out of git on purpose and still works on them in Foam. An earlier
attempt ([#1413](https://github.com/foambubble/foam/pull/1413)) was put on
hold for that reason. So this is opt-in, through a setting of Foam's own,
`foam.files.excludeGitIgnore`, off by default.

It doesn't follow VS Code's `explorer.excludeGitIgnore`, although Foam does
fold VS Code's `files.exclude` into its own exclusions. That setting is about
what the Explorer shows. Tidying the Explorer shouldn't make personal notes
leave Foam, and keeping generated files out of the graph shouldn't need them
hidden from the Explorer.

A gitignored file is then treated like one `foam.files.exclude` matches: it
is not part of Foam's workspace, and a link to it is a placeholder.

## Acceptance criteria

- **AC-1**: Given `foam.files.excludeGitIgnore` off (the default) and a note
  matched by the workspace's `.gitignore`, when Foam loads, then the note is in
  Foam's workspace, as today, whether `explorer.excludeGitIgnore` is on or off.
  _verify: unit_
- **AC-2**: Given `foam.files.excludeGitIgnore` on and a `.gitignore` at the
  workspace root listing `generated/`, when Foam loads, then notes and
  attachments under `generated/` are not in Foam's workspace: `[[` completion
  doesn't offer them, and a wikilink to one of them is a placeholder.
  _verify: e2e_
- **AC-3**: Given the setting on, a file is left out exactly when git would
  ignore it, for each of these in a `.gitignore`: a pattern with no slash,
  which matches at any depth; a leading `/`, which anchors the pattern to the
  `.gitignore`'s folder; a trailing `/`, which matches folders only; `*`, `?`,
  `[...]` and `**`; `#` comments and blank lines; `!`, which re-includes a
  file an earlier pattern ignored, unless a folder above that file is
  ignored; and `\#`, `\!` and `\ ` escapes.
  _verify: unit_
- **AC-4**: Given the setting on and `notes/.gitignore` containing `drafts/`,
  when Foam loads, then `notes/drafts/a.md` is left out and `drafts/b.md` at
  the root is not. Patterns in a nested `.gitignore` are relative to its own
  folder, and a deeper `.gitignore` can re-include what a shallower one
  ignores, as in git.
  _verify: unit_
- **AC-5**: Given the setting on and a multi-root workspace whose first folder
  has a `.gitignore` listing `archive/`, when Foam loads, then `archive/` in
  the first folder is left out and `archive/` in the second folder is not.
  _verify: unit_
- **AC-6**: Given the setting on, a file is in Foam's workspace only if
  `foam.files.include` includes it, neither `foam.files.exclude` nor
  `files.exclude` excludes it, and no `.gitignore` ignores it. A `!` pattern
  in a `.gitignore` never brings back a file those settings exclude.
  _verify: unit_
- **AC-7**: Given the setting on, when a `.gitignore` in the workspace is
  created, changed or deleted, or a folder holding one is moved, then Foam asks
  to reload the window, as it does when `foam.files.exclude` changes. When
  `foam.files.excludeGitIgnore` itself is turned on or off, Foam asks the same.
  With the setting off, editing a `.gitignore` shows nothing.
  _verify: e2e_
- **AC-8**: Given a workspace whose `.vscode/settings.json` sets
  `"foam.files.excludeGitIgnore": true`, when the `foam` CLI loads it (and so
  `foam mcp`), then gitignored notes are left out, as in AC-2 to AC-6.
  Without the setting, they are included.
  _verify: unit_
- **AC-9**: `docs/user/recipes/notes-in-a-subfolder.md`, the page on Foam's
  file settings, tells a reader how to keep gitignored files out of Foam. It
  says that the Explorer still shows those files, with the VS Code setting that
  hides them there, and that the `foam` CLI only sees Foam's setting in the
  workspace's `.vscode/settings.json`.
  _verify: human_

## Out of scope

- **`.git/info/exclude` and git's global excludes file.** They belong to one
  machine and one clone, so the same workspace would hold different notes in
  VS Code, on another machine, or in CI's `foam` CLI run.
- **A `.foamignore` file**, suggested on the issue. `foam.files.exclude` is
  already a list of what Foam alone should skip. A second place to write it,
  in another syntax, adds a way to do the same thing.
- **Applying `.gitignore` changes without a reload.** No exclusion setting is
  applied live today. This follows them.
- **Asking to reload when `files.exclude` changes.** Foam doesn't do this
  today either, and it is unrelated to `.gitignore`.
- **Telling `TODO.md` from `todo.md` on a case-sensitive file system.** Foam
  matches `foam.files.include` and `foam.files.exclude` without regard to
  case on every platform, and `.gitignore` patterns follow them. Git does the
  same on Windows and macOS, but on Linux it would keep `todo.md` when the
  `.gitignore` says `TODO.md`. Matching case where the file system does is a
  change for all three.

## Open questions

- **A `.gitignore` above the workspace folder.** When VS Code opens a
  subfolder of a repository, git still applies the repository root's
  `.gitignore` to it. Assumed: only `.gitignore` files inside a workspace
  folder count, because that's the only part of the disk Foam reads. Would you
  rather walk up to the repository root?
- **A folder that isn't a git repository.** Git ignores a `.gitignore` outside
  a repository. Assumed: Foam applies it anyway, because someone who turned on
  the setting and wrote the file expects it to work. If the Explorer turns out
  to differ on this, the implementation should report it instead of guessing.

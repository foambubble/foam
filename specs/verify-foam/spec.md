---
type: feature
created: 2026-12-19
---

# Verify a change in a real Foam

## Context

An agent that changes Foam proves it with unit and e2e tests. Those see the VS
Code API, not the window. For a criterion about the window it writes a
`*.ui.ts` ([ui-test-tier](../ui-test-tier/spec.md)). Nothing lets it open a
running Foam, try the change, look at the result, and hand a reviewer what it
saw. The reviewer reads the diff instead. This is the verification layer from
the analysis of Lauren Tan's "All Code Is Slop (Except Mine)": the agent drives
the real app, a feature map tells it how, and review means looking at the
artifacts it produced (screenshots, accessibility snapshots, command output),
not at the code. The maintainer asked for it on 2026-12-19, once the
static-analysis layer had landed. Evidence should _show_: what is on screen
before and after, and steps a reviewer can run again. Prose covers only what
an example can't.

Two shapes were weighed:

- **Throwaway `*.ui.ts` files.** They need no new code, but:
  - each attempt opens a new window;
  - the agent sees nothing until the run ends;
  - the driver, `src/test/ui/vscode-window.ts`, works only inside Vitest: it
    launches from `inject`, closes in `onTestFinished`, and names its
    screenshot folder after the running test.
- **One shell command per action, against a window that stays open.** The
  agent looks after each step and adjusts, as a person would, and the steps
  it took can be run again.

A probe on 2026-12-19 showed the second shape is cheap. A VS Code 1.136.0
window, launched with a debugging port and this checkout's extension, stayed
open after the launching process exited. A fresh Node process then connected
in about 50 ms, ran a Foam palette command, saved a screenshot and read an
accessibility snapshot; another process closed the window. This spec takes the
second shape. A check that should keep holding still becomes a `*.ui.ts`.

Facts a plan will need:

- **The driver.** It already does most of the driving: palette commands by
  title, quick open, typing, reading the editor's drawn lines, hover, webview
  frames, settings, reload and screenshots. It finds elements by role and
  accessible name. Three UI tests use it.
- **The `foam` CLI** covers core behaviour without a window: `list`,
  `note show --links`, `rename`, `daily`, `tag`, `lint`, `graph`.
- **pstack's `/create-verification-skill`** (cursor/plugins) is the template:
  - launch, a read-only health check, drive, evidence, cleanup;
  - one feature-map file per feature, with sections for sub-features, how a
    user reaches it, how to drive it, and gotchas;
  - proof standards: take the user's path, capture the action and the
    resulting state, and check side effects.

  It was read, not installed.
- **Environment.** VS Code launched from a Claude Code terminal needs
  `ELECTRON_RUN_AS_NODE` removed. VS Code's IPC socket fails past 104
  characters on macOS, which is why the driver puts profiles under
  `os.tmpdir()`. Claude Code matches Bash calls against an allowlist, so one
  command shape means one entry.

## Acceptance criteria

- **AC-1**: Given a built checkout and any folder of notes, when an agent runs
  the verify command's open action on it, then:
  - a VS Code window opens on a copy of the folder, with this checkout's
    extension and a fresh profile;
  - the action returns once Foam has activated, and prints the copy's path and
    the run's evidence folder;
  - the window stays open across later commands until the close action. Close
    also works when the window has already died, and it removes the copy and
    the profile.

  The source folder is never modified. A second open in the same checkout while
  a window is open fails and says so. Two checkouts can each have a window. A
  status action reports whether this checkout's window is open and responding,
  and which workspace and evidence folder it has.
  _verify: human_
- **AC-2**: Given an open window, then an agent can do each of these as its own
  invocation of the same command:
  - run a palette command by its title;
  - open a workspace file;
  - type text and press keys into whatever has focus;
  - click an element found by role and accessible name, in the workbench or
    in a webview such as the graph or the Markdown preview;
  - hover text in the editor;
  - reload the window.

  A step that can't find its target exits non-zero. Its message names what it
  looked for, and it saves a screenshot of the window as it was.
  _verify: human_
- **AC-3**: Given an open window, then an agent can save, under a name it
  chooses, into the run's evidence folder:
  - a screenshot of the window;
  - an accessibility snapshot, as text, of the window or of one element found
    by role and name, including the content of a webview;
  - the lines drawn in the focused editor.

  Each capture prints its path.
  _verify: human_
- **AC-4**: Given an open window, when an agent runs a `foam` CLI command
  through the verify command, then it runs on the window's workspace copy. The
  evidence records the command line, stdout, stderr and exit code. This makes
  a change on disk, such as a rename that rewrote links, checkable after an
  action in the window.
  _verify: human_
- **AC-5**: Given a run's steps, then its evidence folder holds a report a
  reviewer reads top to bottom:
  - every step in order, each with the exact command line that performed it,
    so it can be run again;
  - screenshots shown as images;
  - snapshots, editor lines and CLI output shown as text;
  - a failed step marked as failed, with its message and screenshot.

  The folder is ignored by git, survives the close action, and is never
  overwritten by a later run.
  _verify: unit_
- **AC-6**: Given the UI tests in the repo, then they run and keep failure
  screenshots as before. The verify command and the UI tests share one driver,
  so a fix to how either finds the palette, the editor or a webview applies to
  both.
  _verify: ui_
- **AC-7**: Given a UI test of the verify command itself, then it opens a
  folder, runs a palette command, takes a screenshot and closes. It checks that
  the screenshot and the report exist after the close, and that the window and
  workspace copy are gone. This keeps the command working across VS Code
  updates through the weekly UI run.
  _verify: ui_
- **AC-8**: Given `.claude/skills/verify-foam/`, then an agent reading it cold,
  with any shell, can build, open, drive, capture and close. The skill says:
  - when the `foam` CLI alone is enough;
  - that a run is handed over with the test that keeps checking each thing it
    shows, written at the cheapest level that can see it if there is none:
    a `*.ui.ts` only for what the window alone shows;
  - the proof standards: take the user's path, capture before and after the
    action, check side effects on disk.

  Its feature map has one entry each for: daily note, wikilink completion,
  backlinks and connections, graph, rename refactor, templates, preview embeds,
  and tags. Each entry says how a user reaches the feature, gives the exact
  commands to drive it from a named fixture in the repo, says what evidence
  shows it working, and lists the gotchas found while running it.
  _verify: human_
- **AC-9**: Given the feature map, then every entry has been run end to end
  from the skill's instructions alone, and fixed where it failed. The pull
  request shows the evidence from at least two entries: one in the editor
  (completion or rename) and one in a webview or side bar (graph, preview or
  connections).
  _verify: human_

## Out of scope

- **Assertions.** The verify command shows; it does not pass or fail on
  behaviour. That is a `*.ui.ts`'s job.
- **Publishing evidence.** Attaching it to pull requests or uploading it
  anywhere. Nothing leaves the machine. The agent points at the report, and the
  contributor decides what to share.
- **CI and the stage skills.** Using it from `@claude implement` in
  `claude.yml`, or wiring it into the implement and review skills, is a
  follow-up once it has proved itself locally.
- **Video and GIFs.** Before and after screenshots carry the evidence for now.
  The README GIF rig stays separate.
- **Other surfaces.** Other editors, such as the Markdown Editor, VS Code for
  the Web, and Windows.
- **Maintaining the map.** A loop that keeps the map current as features
  change, like pstack's `/maintain-verification-skill`.
- **Features beyond the eight.** Smart folders, lint, AI.

## Open questions

- **Run every entry, or two?** The brief asked to prove at least two. An entry
  that was never run may hold steps that don't work, and an agent can't tell
  them from steps that do. Assumed: AC-9 runs every entry once, and the pull
  request shows two. The alternative is to run two and mark the rest unproven.
- **Which platforms?** Assumed: proved on macOS only. Linux should work under
  `xvfb-run`, as the UI tests do, but nothing in this spec runs it there.
- **One fixture or several?** Assumed: one small committed fixture with what all
  eight entries need (links, an embed, tags, a template, daily-note settings).
  The open action also takes any other folder, such as `docs/`.

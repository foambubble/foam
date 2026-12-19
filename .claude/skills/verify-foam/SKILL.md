---
name: verify-foam
description: Check a change in a real VS Code window running this checkout's Foam, and leave evidence a reviewer can look at instead of reading the code — screenshots, accessibility snapshots, editor text, foam CLI output. Use after changing user-facing behavior, before calling it done, or when asked to show a feature working.
---

# Verify a change in a real Foam

`yarn verify-foam` drives a VS Code window that runs this checkout's
extension. Each call does one action. Every step lands in a report that a
reviewer reads top to bottom: the command that ran it, then what it saved.

Tests prove a behavior and keep proving it. This shows a person a behavior,
once. So a run isn't done until each thing it shows has a test that keeps
checking it: see [Handing over](#handing-over).

When the change is in core and the `foam` CLI exposes it, no window is
needed. Run the CLI on a copy of the fixture, and quote the command and its
output:

```sh
cp -R .claude/skills/verify-foam/fixture /tmp/verify-fixture
yarn -s foam links watering --workspace /tmp/verify-fixture
```

## Setup

```sh
nvm use && yarn && yarn build
```

Run `yarn build` again after every change. The window runs the built
extension, not the source. The report's header shows when the bundle was
built.

## The loop

```sh
yarn verify-foam open .claude/skills/verify-foam/fixture   # a copy of it, in a new window
yarn verify-foam open-file garden.md                       # drive…
yarn verify-foam screenshot garden                         # …and capture
yarn verify-foam close                                     # always; the evidence stays
```

- **One window per checkout.** `open` refuses while one is open.
  `yarn verify-foam status` says whether there is one and where its report
  is.
- **Any folder works.** `open docs` opens Foam's own documentation as a
  larger workspace. The source folder is never changed.
- **Close always,** including after a failure. It also cleans up a window
  that has crashed.
- **Evidence** goes to `packages/foam-vscode/out/verify/<time>-<folder>/`:
  `report.md` plus one file per capture, numbered by step.

## Actions

`yarn verify-foam help` lists them.

| Action                                                | Does                                                                                               |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `command <title>`                                     | runs a palette command by its title                                                                |
| `open-file <path>`                                    | opens a workspace file through Quick Open                                                          |
| `type <text>`, `press <key>`                          | keys to whatever has focus. Key names are Playwright's: `Enter`, `Escape`, `F2`, `ControlOrMeta+S` |
| `click --role R --name N [--webview SEL]`             | clicks an element                                                                                  |
| `click-text <text>`                                   | clicks text in the focused editor, putting the cursor there                                        |
| `hover <text>`                                        | moves the mouse over text in the focused editor                                                    |
| `wait --role R --name N [--webview SEL]`              | waits up to 10 s for an element                                                                    |
| `reload`                                              | reloads the window                                                                                 |
| `screenshot <name>`                                   | saves the window as a PNG                                                                          |
| `snapshot <name> [--role R --name N] [--webview SEL]` | saves the accessibility tree of the window, one element, or a webview, and prints it               |
| `lines <name>`                                        | saves the lines drawn in the focused editor, and prints them                                       |
| `foam <args>`                                         | runs the `foam` CLI on the window's workspace copy                                                 |

A step that fails exits 1, prints what it was looking for, and saves a
screenshot of the window as it was. Look at that screenshot before you
retry.

## Finding things

- **By role and accessible name,** as a screen reader sees them. `--name`
  matches part of the name, ignoring case. A name that matches several
  elements fails and lists them; use more of the name.
- **`wait` takes the first match anywhere in the window.** A wait for
  `--role treeitem --name Tomatoes` is met by the Explorer's `tomatoes.md`
  before the view you mean has drawn anything. Wait for something only the
  result has, and read the snapshot you capture after it.
- **When you don't know a name,** `snapshot` with no `--role` prints the
  whole tree. So does a failure screenshot, looked at alongside the message.
- **Webviews** need `--webview` with a CSS selector found in their
  document: `foam-graph` for the graph, `.markdown-body` for the Markdown
  preview.

## Proof standards

- **Take the user's path:** the palette, keys and clicks a person would use.
  Don't call internals, and don't change settings a user wouldn't.
- **Capture before and after** the action the change is about, so the
  difference shows.
- **Wait for the result before capturing.** A capture straight after an
  action can catch the window mid-draw: a tree with no rows, a preview with
  no embed. `wait` for the element that shows the result first.
- **Check side effects on disk** with the `foam` step: `foam links`,
  `foam note show <note> --content`, `foam list …`. The editor can show an
  unsaved change that never reached the file.
- **A failing step is a finding.** Don't change the journey until it passes.
  Report the step, its message and its screenshot.

## Handing over

A run shows the change once. Before you hand it over, list what the report
shows and the test that keeps checking each thing. For the rename entry:

| The report shows                                                     | Kept by                                                                                             |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| F2 on `[[watering]]` offers `watering`                               | `note-rename-provider.spec.ts`: should return the target of a wikilink and its name as placeholder  |
| the note moves, and `garden` and `tomatoes` link to `[[irrigation]]` | `rename-dispatch.spec.ts`: should give a note rename started on a wikilink to Foam, moving the file |

Search the tests for each claim. Where none checks it, write one, at the
cheapest level that can see it (`docs/dev/testing-conventions.md`):

- a `*.test.ts` for what Foam decides: which links, which edits, which text;
- a `*.spec.ts` for what the VS Code API can see: a command's result, what a
  provider answers through VS Code (`vscode.executeDocumentRenameProvider`
  and the like go through the same registry as F2), a file on disk;
- a `*.ui.ts` only for what the window alone shows: a webview's content,
  editor widgets such as completion and hover, theme colours, what survives a
  reload. Write it from the run: the roles, names and waits it found are the
  test's locators.

A bug fix already started with a failing test, so its row names that test. A
claim you judge not worth a test stays in the table, with why.

Then give the contributor the report's path, the steps that show the change,
and the table. The evidence stays on this machine until the contributor
decides to share it.

## Feature map

Each entry is one block of commands from `open` to `close`, on the fixture
in this folder. Run it as it is to see the feature working, then adapt it to
the change you are verifying. A reviewer can run the same block to repeat
it.

- [Daily note](features/daily-note.md)
- [Wikilink completion](features/wikilink-completion.md)
- [Backlinks and connections](features/connections.md)
- [Graph](features/graph.md)
- [Rename refactor](features/rename.md)
- [Templates](features/templates.md)
- [Preview embeds](features/preview-embeds.md)
- [Tags](features/tags.md)

The fixture: `garden` links to `tomatoes` and `watering` and embeds
`watering`. `tomatoes` links to `watering`. `mulching` has no links, and
`jobs` is empty, for typing into. There are three tags (`outdoors`,
`routine`, `vegetables`) and one template, `Plant`, which files notes under
`plants/`. Add files to the fixture when an entry needs them, rather than
editing a run's workspace by hand.

## Gotchas

- `lines` gives the lines as drawn, so a long line wrapped in a narrow
  editor comes back as several.
- The window has VS Code's default size, which depends on the screen.
  Screenshots differ between machines.
- Edits made by typing stay unsaved unless the step saves them
  (`press ControlOrMeta+S`), so `foam` steps don't see them.
- Commands come from the repo root. Paths you give `open` resolve from the
  directory you are in.

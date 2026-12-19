# Plan: Verify a change in a real Foam

## Approach

`yarn verify-foam <action> …` from the repo root. The root script calls
`yarn workspace foam-vscode verify`, which runs
`vite-node src/test/ui/verify/cli.ts --`. vite-node is what Vitest already uses
to run TypeScript, so the CLI runs the driver's source exactly as the UI tests
do. It needs no compile step, and a probe measured it starting in about 0.5 s.
It becomes a declared devDependency of `foam-vscode` at the version Vitest
pulls in (3.2.4). `node src/….ts` is not an option: foam-vscode is CommonJS,
and the driver uses parameter properties, which Node's type stripping rejects.

The window is a detached VS Code. `open` copies the folder into a temp dir
under `os.tmpdir()`, which keeps the socket path short. It writes the profile
and spawns the executable with the UI tests' arguments plus
`--remote-debugging-port=0`, using `detached` and `unref`. VS Code writes the
port to `<user-data>/DevToolsActivePort`. Every action then reads the session
file, connects with `chromium.connectOverCDP`, finds the `workbench.html`
page, turns focus emulation on again (it lasts only as long as the CDP session
does), wraps the page in `VSCodeWindow`, acts, and disconnects.

Probes against 1.136.0 found:
- the window was up in 0.6 s and Foam active in 5 s;
- a new process connects in about 50 ms;
- webview frames and their accessibility snapshots are reachable;
- Electron has no `Browser.getWindowForTarget`, so the window keeps VS Code's
  default size (1440×900 here) instead of the tests' 1280×800;
- SIGTERM to the process group did not close VS Code within 8 s, but CDP
  `Browser.close` did.

`close` therefore sends `Browser.close`, waits up to 10 s for the pid to exit,
then SIGKILLs the process group it spawned. It removes the temp dir and the
session file either way, so a window that has already died closes too. The
daemon alternative was rejected: a Node process holding Playwright's
`_electron.launch` would have to outlive the shell call, because Playwright
kills what it launched when its process exits. That means a socket server and
a second process to manage, where VS Code itself can be the long-lived process.

The driver splits along the Vitest line; importing `vitest` outside the runner
throws. `src/test/ui/vscode-window.ts` keeps `VSCodeWindow` and gains what
both front ends share:
- the base settings;
- writing a profile;
- the launch arguments;
- the environment without `ELECTRON_RUN_AS_NODE`;
- `startFoam(page)`: focus emulation, wait for contributions, activate Foam.

`openVSCode` moves to `src/test/ui/open-vscode.ts` with the Vitest-only parts:
`inject`, `onTestFinished`, and the per-test screenshot dir. The three
`*.ui.ts` files and the example in `testing-conventions.md` import it from
there. The CLI lives in `src/test/ui/verify/`, inside the harness folder, so
`ui-tests.yml` runs every UI test when it changes, its own included.

State lives in `packages/foam-vscode/out/verify/`, which `out` already
gitignores, next to `out/ui-test-results/`. `FOAM_VERIFY_OUT` overrides it, so
the AC-7 test never meets an agent's open window. `session.json` holds the pid,
temp dir, workspace, profile, source and evidence folder. Each run gets
`<date>T<time>-<folder name>/`, created with a suffix when the name is taken.
Inside it, `steps.json` is the record, and `report.md` is rendered from it
after every step by a pure `renderReport`. Each capture's file name starts
with the step number, so the folder sorts in run order.

## Actions

| action                                       | does                                                                                                                |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `open <folder>`                              | copy, launch, wait for Foam; print workspace and evidence paths                                                     |
| `status`                                     | open and responding, open but not responding, or none; workspace and evidence                                       |
| `close`                                      | as above; prints the report path                                                                                    |
| `command <title>`                            | `runCommand`                                                                                                        |
| `open-file <path>`                           | `openFile`                                                                                                          |
| `type <text>` / `press <key>`                | `page.keyboard`; key names are Playwright's (`Enter`, `ControlOrMeta+S`)                                            |
| `click --role R --name N [--webview SEL]`    | `getByRole` in the page, or in `webview(SEL)`                                                                       |
| `click-text <text>`                          | `clickText`: puts the cursor on text in the editor, for F2 and the like                                             |
| `hover <text>`                               | `hoverText`                                                                                                         |
| `wait --role R --name N [--webview SEL]`     | waits for an element, so a capture doesn't catch the window mid-draw                                               |
| `reload`                                     | `reload`                                                                                                            |
| `screenshot <name>`                          | `NN-<name>.png`                                                                                                     |
| `snapshot <name> [--role --name --webview]`  | `ariaSnapshot()` of the window, an element or a webview's body, to `NN-<name>.aria.yml`; also printed              |
| `lines <name>`                               | `editorLines` to `NN-<name>.txt`; also printed                                                                      |
| `foam <args…>`                               | `packages/foam-cli/out/index.js` with `FOAM_WORKSPACE` set to the copy; stdout and stderr saved, exits with its code |

Every action except `status` and `close` is a step. A step that throws saves
`NN-failure.png` and records the message. It prints the message and exits 1.
Usage errors exit 2 and record nothing. Paths given by the user resolve
against `INIT_CWD`, where yarn was invoked. The report shows each step as
`yarn verify-foam …` with shell quoting, so it can be pasted from the repo
root. Its header names the source folder, the commit and whether the tree was
dirty, and when the extension bundle was built. Building is a step a reviewer
can't see, and a stale bundle is the easiest false pass.

## Work breakdown

1. Split the driver: `vscode-window.ts` (shared) and `open-vscode.ts`
   (Vitest). Update the three UI tests and the doc. Run `test:ui`.
2. `report.ts` with `renderReport`, `shellQuote` and `createRunDir`.
   `report.test.ts` first, for AC-5.
3. `session.ts` (launch, connect, close, the session file) and `cli.ts`
   (parse with `util.parseArgs`, dispatch, record steps). Add `vite-node`, the
   `verify` script and the root `verify-foam` script.
4. `verify.ui.ts` for AC-7, which spawns `yarn verify-foam` with
   `FOAM_VERIFY_OUT` set to a temp dir.
5. Fixture `.claude/skills/verify-foam/fixture/`: notes with links, an embed,
   tags, a template under `.foam/templates/`, and `.vscode/settings.json` for
   the daily note. `SKILL.md` covers setup, actions, proof standards, cleanup,
   and when to use the CLI or a `*.ui.ts`. `features/<feature>.md` has one
   file per map entry. Add a pointer in `CLAUDE.md`'s skill list and a line in
   `AGENTS.md`'s Testing section, so agents other than Claude find it.
6. Run every entry from `SKILL.md` alone and fix what fails, in the map or the
   CLI. Keep the runs' evidence.
7. `yarn test:unit` in foam-vscode, `yarn lint`, and `test:ui` (all four).

## AC verification map

- AC-1 → the proof runs (AC-9) open, check status, and close. `verify.ui.ts`
  covers open and close. A second `open` refusing, and `close` after killing
  the window by hand, are each run once and recorded in the PR.
- AC-2, AC-3, AC-4 → the proof runs' reports use every action. A step that
  can't find its target is shown in one report.
- AC-5 → `src/test/ui/verify/report.test.ts`.
- AC-6 → the existing `*.ui.ts` pass after the split. The CLI imports
  `VSCodeWindow` and the launch pieces from `vscode-window.ts`, with no copy.
- AC-7 → `src/test/ui/verify/verify.ui.ts`.
- AC-8 → `SKILL.md` and `features/`.
- AC-9 → one report per entry under `out/verify/`. The PR description points
  at two of them.

## Decisions

- Run every entry, or two? → Every entry, as approved with the spec.
- Platforms → macOS only. The UI tier already runs under `xvfb-run` on Linux,
  and nothing here is macOS-specific except the probe's numbers.
- Fixture → one, committed next to the skill. `open` also takes any folder.
- Window size → VS Code's default; see Approach. Screenshots differ between
  machines, which is acceptable for evidence that isn't compared by pixel.
- `wait` and `click-text` were added during the proof runs. A snapshot
  taken straight after expanding a view caught the tree with no rows, and
  the rename journey needed the cursor on a wikilink before F2.

## Risks

- A window left running when an agent stops halfway. `status` reports it,
  `close` removes it, and `open` refuses while it exists, saying to close
  first.
- VS Code helpers outliving `close`: the process group is killed when the main
  process won't exit.
- The CLI and the tests drifting apart: they share the driver, `verify.ui.ts`
  runs weekly, and any change under `src/test/ui/` runs all UI tests.

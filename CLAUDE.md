# CLAUDE.md

@AGENTS.md

The rest of this file is specific to Claude Code.

## Slash commands

Defined in `.claude/commands/`:

- `/research-issue <issue>` — researches a GitHub issue into `.agent/tasks/<issue>-<sanitized-title>.md`. Before working on an issue, check whether that file exists; if not, suggest running the command.
- `/prepare-pr` — PR title and description ready to paste, plus lint results and reviewer notes.
- `/update-changelog [package]` — drafts the changeset fragments missing for commits since the last release.
- `/review-docs [user|dev]` — audits the docs tree for stubs, stale content, and dangling references.

## Skills

Defined in `.claude/skills/`:

- `/write-spec <issue-number|problem statement>` — the spec procedure AGENTS.md points at. Given an issue it commits the spec on `<type>/<slug>`; given an idea it writes to `specs.local/` instead. It never pushes or opens a PR locally.

- `/verify-foam` — drives a VS Code window running this checkout's Foam through `yarn verify-foam`, and leaves a report of screenshots, accessibility snapshots and `foam` CLI output for review. Its feature map has a runnable journey per user-facing feature.

`.github/workflows/spec.yml` runs the write-spec skill unattended when an issue is labelled `agent:spec` — there, and only there, it pushes the branch, opens a draft PR, and removes the label.

## Showing finished work

The change working, which AGENTS.md asks for when you close a piece of work, goes into the conversation itself:

- a screenshot or GIF: send it with `SendUserFile` (`display: "render"`);
- several screenshots, before and after side by side, or anything to click: an artifact;
- output, logs or caller code before and after, or a docs diff: code blocks in the reply.

In a session without those tools, give the paths and say what each one shows.

## Permissions

Bash calls are matched against the contributor's allowlist in `.claude/settings.local.json` (untracked). Simple single-purpose commands match; compound ones prompt — that's why AGENTS.md asks for simple commands. Introducing a new command shape (`cd && python`, `cd && cargo`)? Add it to the allowlist first.

## Working outside the main checkout

The Bash tool's CWD is always the main checkout, not wherever you last `cd`'d. To avoid a prompt per call:

- `git -C <path> <subcommand>` for git
- For yarn, in order of preference: `yarn workspace <package> <cmd>`, `yarn --cwd <path> <cmd>`, `cd <path> && yarn <cmd>`
- `cd <path> && npm <cmd>` for npm
- Don't mix `git -C` with `cd &&` in one command

`.agent/` scratch — plans and issue research — lives only in the main checkout, never in a worktree. Tracked specs under `specs/` are ordinary repo files and belong on the branch like any other change.

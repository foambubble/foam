# Foam CLI

The `foam` command line tool lets you work with your Foam workspace from the terminal — search, inspect, and manage notes without opening VS Code.

## Installation

```bash
npm install -g foam-cli
```

## Usage

```
foam <command> [options]
```

Set the `FOAM_WORKSPACE` environment variable to avoid typing `--workspace` on every command:

```bash
export FOAM_WORKSPACE=/path/to/your/notes
```

Most commands accept `--format json` for machine-readable output, useful for scripting.

## Files outside the workspace

Commands only change files inside the workspace. If a path leads outside it, for example through a folder that is a symlink to somewhere else, the command stops with `Cannot write outside the workspace: <path>` instead of writing there. To work with those files, run the command with `--workspace` pointing at the folder they live in.

## Commands

| Command     | Description                                       |
| ----------- | ------------------------------------------------- |
| [[config]]  | Read or change your personal CLI settings         |
| [[daily]]   | Show or create the daily note for a date          |
| [[graph]]   | Export the links between notes as JSON            |
| [[grep]]    | Search note content by pattern                    |
| [[links]]   | Show links to and from a note                     |
| [[lint]]    | Check notes for issues                            |
| [[list]]    | List notes, tags, orphans, placeholders, and more |
| [[mcp]]     | Expose the workspace to AI agents via MCP         |
| [[note]]    | Show, create, move, or delete notes               |
| [[outline]] | Show the heading structure of a note              |
| [[query]]   | List and run saved queries                        |
| [[rename]]  | Rename notes, tags, sections, or block anchors    |
| [[search]]  | Search notes by title, tag, or frontmatter        |
| [[tag]]     | List, rename, or search tags                      |
| [[update]]  | Check for a newer version of foam-cli             |

[config]: cli/config.md 'foam config'
[daily]: cli/daily.md 'foam daily'
[graph]: cli/graph.md 'foam graph'
[grep]: cli/grep.md 'foam grep'
[links]: cli/links.md 'foam links'
[lint]: cli/lint.md 'foam lint'
[list]: cli/list.md 'foam list'
[mcp]: cli/mcp.md 'foam mcp'
[note]: cli/note.md 'foam note'
[outline]: cli/outline.md 'foam outline'
[query]: cli/query.md 'foam query'
[rename]: cli/rename.md 'foam rename'
[search]: cli/search.md 'foam search'
[tag]: cli/tag.md 'foam tag'
[update]: cli/update.md 'foam update'

# foam query

List and run your saved queries.

```
foam query <subcommand> [options]
```

Saved queries are the ones shown as [[smart-folders]] in VS Code. Each one is a YAML file in the `.foam/queries/` folder of your workspace, and its id is the file name without `.yaml`.

The examples below use this query, saved as `.foam/queries/work-in-progress.yaml`:

```yaml
name: Work in Progress
description: Notes I have not finished
filter:
  and:
    - tag: '#wip'
    - not:
        tag: '#archive'
sort: title ASC
```

## Subcommands

### list

List all saved queries, with the number of notes each one matches.

```bash
foam query list
# work-in-progress (2)  Work in Progress — Notes I have not finished
```

### run

Print the notes that match a saved query, one path per line.

```bash
foam query run <id>
```

Example:

```bash
foam query run work-in-progress
# projects/garden-plan.md
# notes/team-meeting.md
```

Get the results as JSON for scripting:

```bash
foam query run work-in-progress --format json
```

### show

Print the YAML of a saved query.

```bash
foam query show <id>
```

## Global options

| Option              | Description                                                                |
| ------------------- | -------------------------------------------------------------------------- |
| `--workspace <dir>` | Workspace root (default: `FOAM_WORKSPACE` env var, then current directory) |
| `--format <fmt>`    | Output format: `text` (default) or `json`. Applies to `list` and `run`     |

See also [[foam-queries]] for the query syntax. For a one-off search that you don't want to save, use [[search|foam search]].

[smart-folders]: ../../features/smart-folders.md 'Smart Folders'
[foam-queries]: ../../features/foam-queries.md 'Foam Queries'
[search|foam search]: search.md 'foam search'

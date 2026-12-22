# foam graph

Export the links between your notes as JSON.

```
foam graph [options]
```

Use it to draw your own graph, or to analyze your notes with other tools. To explore the graph visually, use the [[graph-view]] in VS Code.

## Options

| Option                   | Description                                                                |
| ------------------------ | -------------------------------------------------------------------------- |
| `--include-placeholders` | Also include the targets of broken links                                   |
| `--workspace <dir>`      | Workspace root (default: `FOAM_WORKSPACE` env var, then current directory) |

## Examples

Save the graph to a file:

```bash
foam graph > graph.json
```

Count the notes and files in the graph, using [jq](https://jqlang.org):

```bash
foam graph | jq '.nodes | length'
```

List the notes that link to a given note:

```bash
foam graph | jq -r '.links[] | select(.target == "projects/garden-plan.md") | .source'
# notes/team-meeting.md
```

## Output

The output has a list of `nodes` and a list of `links` between them:

```json
{
  "nodes": [
    {
      "id": "notes/team-meeting.md",
      "type": "note",
      "title": "Team meeting",
      "properties": { "tags": ["wip"] },
      "tags": [{ "label": "wip" }]
    },
    {
      "id": "projects/garden-plan.md",
      "type": "note",
      "title": "Garden plan",
      "properties": {},
      "tags": []
    }
  ],
  "links": [
    { "source": "notes/team-meeting.md", "target": "projects/garden-plan.md" }
  ]
}
```

The `id` of a note is its path in the workspace, and `properties` holds its frontmatter. With `--include-placeholders`, the target of a broken link appears as a node of type `placeholder`.

Graph libraries such as [d3-force](https://d3js.org/d3-force) can use this format. With d3-force, tell the link force to match nodes by `id`.

See also [[links|foam links]] for the links of a single note.

[graph-view]: ../../features/graph-view.md 'Graph Visualization'
[links|foam links]: links.md 'foam links'

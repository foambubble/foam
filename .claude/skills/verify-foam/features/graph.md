# Graph

"Foam: Show Graph" opens the graph of notes, tags and links in a webview,
with a controls panel for groups, appearance and forces.

## How a user reaches it

- The palette: "Foam: Show Graph".
- `foam graph` in a terminal prints the same graph as JSON.

## Drive it

```sh
yarn verify-foam open .claude/skills/verify-foam/fixture
yarn verify-foam command 'Foam: Show Graph'
yarn verify-foam wait --webview foam-graph --role button --name 'Hide the controls panel'
yarn verify-foam snapshot controls --webview foam-graph
yarn verify-foam screenshot graph
yarn verify-foam foam graph
yarn verify-foam close
```

## Evidence

- `graph` shows the five notes and the three tags, with Garden linked to
  Tomatoes and Watering, Tomatoes linked to Watering, and Mulching and jobs
  on their own.
- `controls` shows the panel's state as text, such as `Show tags (3)`.
- `foam graph` lists the same nodes and links as JSON.

## Gotchas

- The graph is drawn on a canvas. Its nodes are not in the accessibility
  tree, so the screenshot is the evidence for them, and the snapshot covers
  only the controls.
- The layout is a simulation that moves for a second or two, and lands
  differently on every run. Compare what is linked, not where it is.
- The controls panel covers the graph's top right corner, where a node can
  land. Click `Hide the controls panel` (with `--webview foam-graph`) before
  a screenshot that must show every node.
- `snapshot … --webview foam-graph --role group` matches the panel's four
  sections and fails. Snapshot the whole webview instead.

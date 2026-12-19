# Backlinks and connections

The Connections view in the Explorer lists the links into and out of the
note in the active editor. Each row is a link with its line, and clicking a
row opens that note at the link.

## How a user reaches it

- The Explorer's Connections section, with a note open. Its toolbar switches
  between backlinks, forward links and both.
- `foam links <note>` (alias `foam connections`) in a terminal.

## Drive it

```sh
yarn verify-foam open .claude/skills/verify-foam/fixture
yarn verify-foam open-file watering.md
yarn verify-foam click --role button --name Connections
yarn verify-foam wait --role treeitem --name 'check the [[watering]]'
yarn verify-foam snapshot connections --role tree --name Connections
yarn verify-foam screenshot connections
yarn verify-foam click --role treeitem --name 'check the [[watering]]'
yarn verify-foam wait --role tab --name tomatoes.md
yarn verify-foam screenshot opened-from-connections
yarn verify-foam foam links watering
yarn verify-foam close
```

## Evidence

- `connections` lists Garden with two links (line 3 and the embed on line
  5), and Tomatoes with one. Mulching is not listed.
- `opened-from-connections` shows `tomatoes.md` in front.
- `foam links watering` lists the same three incoming links, read from
  disk.

## Gotchas

- Clicking the Connections header toggles the section. It starts collapsed
  in a new window, so a second click would collapse it.
- The tree's name carries its mode and count (`Connections - all (3)`);
  `--name Connections` matches it.
- Wait for a row only this view has, such as a link's line. `--name
  Tomatoes` is also matched by the Explorer's `tomatoes.md`, so that wait
  passes before the view has drawn a row.

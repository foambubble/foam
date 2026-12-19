# Tags

Foam collects `#tags` from notes. The Tag Explorer lists them with their
counts, and typing `#` offers the existing ones.

## How a user reaches it

- The Explorer's Tag Explorer section.
- Type `#` in a Markdown editor.
- The palette: "Foam: Search Tag" and "Foam: Rename Tag".
- `foam list tags` and `foam tag` in a terminal.

## Drive it

```sh
yarn verify-foam open .claude/skills/verify-foam/fixture
yarn verify-foam click --role button --name 'Tag Explorer'
yarn verify-foam wait --role treeitem --name vegetables
yarn verify-foam snapshot tag-explorer --role tree --name 'Tag Explorer'
yarn verify-foam open-file jobs.md
yarn verify-foam type '#ve'
yarn verify-foam snapshot offered --role listbox --name Suggest
yarn verify-foam screenshot tags
yarn verify-foam foam list tags
yarn verify-foam close
```

## Evidence

- `tag-explorer` lists `outdoors`, `routine` and `vegetables`, one reference
  each.
- `offered` offers `vegetables`.
- `foam list tags` lists the same three. The `#vegetables` in the Plant
  template is not counted: templates are not notes.

## Gotchas

- Clicking the Tag Explorer header toggles the section. It starts collapsed
  in a new window.
- Each row's name carries its count (`vegetables 1 reference, has
  actions`), so match on the tag alone.

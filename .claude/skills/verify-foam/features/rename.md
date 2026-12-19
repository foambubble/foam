# Rename refactor

Renaming a note updates every link to it. F2 on a wikilink renames the note
it points at, and Foam rewrites the links in every note, on disk. Renaming or
moving the file in the Explorer does the same.

## How a user reaches it

- F2 with the cursor on a wikilink, then type the new name and press Enter.
- Rename or move the file in the Explorer.
- `foam note move <note> --to <path>` in a terminal.

## Drive it

```sh
yarn verify-foam open .claude/skills/verify-foam/fixture
yarn verify-foam foam links watering
yarn verify-foam open-file garden.md
yarn verify-foam click-text 'watering]] every'
yarn verify-foam press F2
yarn verify-foam screenshot rename-box
yarn verify-foam type irrigation
yarn verify-foam press Enter
yarn verify-foam wait --role treeitem --name irrigation.md
yarn verify-foam lines garden-after
yarn verify-foam foam links irrigation
yarn verify-foam foam list placeholders
yarn verify-foam close
```

## Evidence

- Before: `foam links watering` lists three incoming links.
- `rename-box` shows the rename box on the link, holding `watering`.
- `garden-after` shows `[[irrigation]]` and `![[irrigation]]` where
  `watering` was.
- `foam links irrigation` lists the same three links, now pointing at
  `irrigation`, on disk. This includes `tomatoes.md`, which was never
  opened.
- `foam list placeholders` finds none: no link was left pointing at the old
  name.

## Gotchas

- `click-text` clicks the first match drawn in the editor, so give it
  enough text to land on the link you mean.
- The rename box opens with the old name selected, so typing replaces it.

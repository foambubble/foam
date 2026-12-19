# Templates

"Foam: Create New Note From Template" offers the templates in
`.foam/templates/`, asks for a title, and creates the note from the
template's text. With a `filepath`, the note is written to that path.

## How a user reaches it

- The palette: "Foam: Create New Note From Template", then pick a template
  and enter a title.
- "Foam: Create New Note" uses `.foam/templates/new-note.md`, if it exists.
- `foam note create --title <title>` in a terminal.

## Drive it

```sh
yarn verify-foam open .claude/skills/verify-foam/fixture
yarn verify-foam command 'Foam: Create New Note From Template'
yarn verify-foam snapshot templates --role listbox --name 'Select a template'
yarn verify-foam click --role option --name Plant
yarn verify-foam wait --role textbox --name input
yarn verify-foam screenshot title-prompt
yarn verify-foam type Basil
yarn verify-foam press Enter
yarn verify-foam wait --role tab --name basil.md
yarn verify-foam lines basil
yarn verify-foam foam note show basil
yarn verify-foam foam note show basil --content
yarn verify-foam close
```

## Evidence

- `templates` lists Plant with its description, as the picker shows it.
- `title-prompt` shows the title box.
- `basil` shows `# Basil` and the rest of the template.
- `foam note show basil` gives its path as `plants/basil.md`: the
  template's `filepath` put it there. `--content` prints the same text as
  the editor, read from disk.

## Gotchas

- The title box's accessible name is `input`. It opens with placeholder text
  selected, so typing replaces it.
- A template without `filepath` opens the note unsaved, and nothing reaches
  the disk until it is saved.

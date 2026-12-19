# Wikilink completion

Typing `[[` in a note offers the workspace's notes. Accepting one writes the
link.

## How a user reaches it

- Type `[[` in a Markdown editor. Keep typing to filter, then press Enter or
  click an option.

## Drive it

```sh
yarn verify-foam open .claude/skills/verify-foam/fixture
yarn verify-foam open-file jobs.md
yarn verify-foam type 'Also [['
yarn verify-foam snapshot offered --role listbox --name Suggest
yarn verify-foam screenshot offered
yarn verify-foam type mul
yarn verify-foam wait --role option --name mulching
yarn verify-foam press Enter
yarn verify-foam lines accepted
yarn verify-foam close
```

## Evidence

- `offered` lists every note in the fixture, each option named like
  `mulching.md, File`.
- `accepted` reads `Also [[mulching]]`.

## Gotchas

- `jobs.md` is empty, so typing starts at its first line. In a note with
  text, `click-text` puts the cursor where you want it first.
- The completed link is unsaved. Press `ControlOrMeta+S` before checking the
  file with a `foam` step.
- Section completion (`[[note#`) and block completion (`[[note#^`) use the
  same listbox.

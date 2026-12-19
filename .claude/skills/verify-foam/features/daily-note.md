# Daily note

"Foam: Open Today's Note" opens today's note, creating it from the daily-note
template first if it doesn't exist. By default it lives at
`journal/<yyyy-mm-dd>.md`.

## How a user reaches it

- The palette: "Foam: Open Today's Note", or "Foam: Open Daily Note" for
  another date.
- `foam daily` in a terminal shows the same note, and `--create` creates it.

## Drive it

```sh
yarn verify-foam open .claude/skills/verify-foam/fixture
yarn verify-foam command "Foam: Open Today's Note"
yarn verify-foam wait --role tab --name "$(date +%F).md"
yarn verify-foam lines daily-note
yarn verify-foam screenshot daily-note
yarn verify-foam foam daily
yarn verify-foam close
```

## Evidence

- The editor shows `# <today>`, the default template's heading.
- The screenshot shows the note under `journal/` in the Explorer.
- `foam daily` prints `journal/<today>.md  [exists]`: the note is on disk,
  where the CLI looks for it too.

## Gotchas

- `foam list notes --type daily-note` lists nothing. The default template
  sets no `type`.
- `foam daily` prints the template's `[info]` log lines before the path.
  They are not errors.
- A warning offers to create a daily-note template. The fixture has none,
  so the default heading is used.
- Around midnight, the date the window uses and the one `date +%F` prints
  can differ.

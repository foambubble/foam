# Preview embeds

`![[note]]` in a note embeds the other note's content. The Markdown preview
draws it as a card, by default with its title.

## How a user reaches it

- The palette: "Markdown: Open Preview to the Side", or the preview button
  in the editor's title bar.

## Drive it

```sh
yarn verify-foam open .claude/skills/verify-foam/fixture
yarn verify-foam open-file garden.md
yarn verify-foam command 'Markdown: Open Preview to the Side'
yarn verify-foam wait --webview .markdown-body --role heading --name Watering
yarn verify-foam snapshot preview --webview .markdown-body
yarn verify-foam screenshot preview
yarn verify-foam close
```

## Evidence

- `preview` has the Garden heading and paragraph, then the Watering heading
  and its text, `Water in the morning, at the base of the plant.`, which
  live in `watering.md`.
- The screenshot shows them inside a bordered card.

## Gotchas

- The preview is a webview, found by `.markdown-body`. Wait for the
  embedded content before capturing: the preview draws the page first.
- Section (`![[note#Section]]`) and block (`![[note#^id]]`) embeds draw the
  same way, with less content.

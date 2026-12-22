# Keep your notes in a subfolder

Sometimes your notes live inside a bigger project rather than in a repository of their own — a `knowledge-base` folder next to your source code, say:

```
my-project/
├── knowledge-base/     ← your notes
├── src/
└── README.md
```

Foam works in this layout with three bits of configuration. There's no single "Foam root" setting: instead you tell Foam which files to index, where your templates live, and where new notes should go.

## 1. Index only your notes

In `.vscode/settings.json`:

```json
{
  "foam.files.include": ["knowledge-base/**"]
}
```

Foam now builds the graph from your notes alone and ignores the rest of the project. Reload the window to apply it.

## 2. Point at your templates

```json
{
  "foam.files.include": ["knowledge-base/**"],
  "foam.templates.folder": "knowledge-base/.foam/templates"
}
```

Your [[templates]] live at `knowledge-base/.foam/templates/` rather than the project root.

## 3. Create new notes in the right place

By default, clicking a `[[new-note]]` placeholder creates the file at the top of the project. To send it to your notes folder instead, create `knowledge-base/.foam/templates/new-note.md`:

```markdown
---
foam_template:
  filepath: 'knowledge-base/${FOAM_TITLE}.md'
---

# ${FOAM_TITLE}
```

Foam uses `new-note.md` whenever it creates a note without being told where to put it, so this covers Ctrl+clicking a placeholder as well as the **Foam: Create New Note** command.

For [[daily-notes]], do the same in `knowledge-base/.foam/templates/daily-note.md`:

```markdown
---
foam_template:
  filepath: 'knowledge-base/journal/${FOAM_DATE_YEAR}-${FOAM_DATE_MONTH}-${FOAM_DATE_DATE}.md'
---

# ${FOAM_DATE_YEAR}-${FOAM_DATE_MONTH}-${FOAM_DATE_DATE}
```

## Leave out what git ignores

If you'd rather index the whole project, your `.gitignore` probably already lists the folders you don't want in Foam: build output, generated docs, caches. Turn on `foam.files.excludeGitIgnore` and Foam leaves them out too:

```json
{
  "foam.files.excludeGitIgnore": true
}
```

It's off by default, so notes you keep out of git on purpose stay in Foam. It's also all or nothing: to leave out build output but keep a gitignored `personal/` folder, leave it off and add the build folders to `foam.files.exclude`. Your list replaces the default one, so copy over the defaults you still want.

The files still show in the Explorer. To hide them there too, turn on VS Code's own `explorer.excludeGitIgnore`.

Reload the window after changing the setting or a `.gitignore`; Foam will remind you. The `foam` CLI sees this setting only in the project's `.vscode/settings.json`, not in your user settings.

## Linking

`[[wikilinks]]` work exactly as they do anywhere else — `[[my-note]]` finds `knowledge-base/my-note.md`, because Foam only indexes your notes folder.

The one thing to know is that a leading slash means "the folder you opened in VS Code", not "my notes folder". So `[[/my-note]]` and `[my note](/my-note.md)` point at `my-project/my-note.md`, which isn't where your notes are. Write `[[/knowledge-base/my-note]]` if you want the full path — or just use `[[my-note]]`, which is shorter and unambiguous.

This also means you can link out to the rest of the project: `[the build script](/scripts/build.sh)` does what you'd expect, and works on GitHub too.

## What stays at the project root

When you delete a note, Foam moves it to `.foam/trash/` at the top of the project, and [[smart-folders]] are saved under `.foam/queries/`. If you'd rather keep everything together, move those folders into your notes directory by hand — Foam will recreate them at the project root next time, so it's a matter of taste rather than correctness.

## Related

- [[first-workspace]] — setting up a Foam workspace
- [[templates]] — the full template reference
- [[wikilinks]] — link syntax, including paths and identifiers

[templates]: ../features/templates.md 'Note Templates'
[daily-notes]: ../features/daily-notes.md 'Daily Notes'
[wikilinks]: ../features/wikilinks.md 'Wikilinks'
[smart-folders]: ../features/smart-folders.md 'Smart Folders'
[first-workspace]: ../getting-started/first-workspace.md 'Creating Your First Workspace'

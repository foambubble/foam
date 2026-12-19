# Change Log

## 0.53.0

### Minor Changes

- Note embeds and the `body`, `content` and `section[...]` fields of Foam queries now work in VS Code Web and other virtual workspaces, where they used to show a "not supported" warning or come out empty. An embed shows "Loading…" until its note has been read.

### Patch Changes

- A JavaScript template that throws something other than an `Error` now reports what it threw, instead of "undefined".
- A query that filters on `$current` now shows no results when there is no current note, instead of every note.

## 0.52.0

### Minor Changes

- `foam.edit.linkReferenceDefinitions` has a new `none` value, which removes the definitions for your wikilinks. With `off`, saving a note no longer removes the old `[//begin]`/`[//end]` block: use `none` for that.

### Patch Changes

- f72f451: The template offered in place of the deprecated daily-note settings now keeps quoted text from `filenameFormat` and `titleFormat`, and reads `MM` as minutes and `TT`/`tt` as AM/PM, as those settings did. Before, `'Journal' yyyy-mm-dd` gave `'Journaml' 2026-01-04` and `HH:MM` showed the month in place of the minutes.
- Frontmatter tags separated by commas alone, as in `tags: hello,world`, are all read, not only the first.
- Link reference definitions already in a note are rewritten to match `foam.edit.linkReferenceDefinitions` when you save the note or run `foam lint --fix`, keeping their title (#1819).
- `$FOAM_PREVIOUS_DAILY_NOTE` finds the previous daily note when your daily note path uses `$FOAM_TITLE_SAFE` or `$FOAM_SLUG`.
- f541aea: `FOAM_DATE_SECONDS_UNIX` resolves to whole seconds, as VS Code's `CURRENT_SECONDS_UNIX` does, instead of a value with milliseconds such as `1634239923.456`.

## 0.51.0

### Minor Changes

- Link and tag suggestions and the Notes filter ignore accents: typing `deja` finds `Déjà vu`.

  In `@foam/core`, `foldForMatching` and `withFoldedForm` are added.

- **Foam: Go to Note** (`Ctrl+Alt+P`, or `Cmd+Alt+P` on macOS) finds a note by its title, path or any of its aliases, with the notes you opened most recently first (#1792).
- The graph can show folders as nodes, each linked to its subfolders and to the files directly inside it. Check **Show folders** in the graph panel, or enable `show.folder` in a view's config (#452).

  In `@foam/core`, `buildGraphData` takes a `folderRoots` option.

### Patch Changes

- Accepting a link suggestion by typing `#` or `|` keeps the cursor inside the link, including the first time in a session.
- A file deleted right after it was created or changed no longer leaves its note behind in the workspace.
- An exclude pattern that names a folder, such as `**/archive`, excludes every file inside it: VS Code no longer adds notes created or changed there, and the CLI now leaves them out too.
- Only `files.exclude` patterns set to `true` exclude notes, and a `!` exception no longer leaves the workspace with no notes. What an exception re-includes stays excluded.

  In `@foam/core`, `filesExcludeGlobs` is added.

- A graph tab restored by a window reload now loads, instead of showing its loading bar until Foam starts some other way.
- The graph switches to the new colours as soon as you change the colour theme.
- The code lens on notes with the old `[//begin]` definitions block is removed. Save the note or run **Foam: Update Wikilink Definitions** to update its definitions.
- Updating link reference definitions no longer fails, or drops the new definition, when a note has a stale definition to remove as well as a new one to add.
- Saving a note updates its own link reference definitions, including with Save All and auto save, instead of those of the note in the active editor. Saving while a preview or the graph is in front no longer stops definitions updating for the rest of the session.
- Bold, italic, code and links are highlighted again in a list item that starts with a wikilink or footnote reference (#1631).
- Text inside math, such as `$\mathbb C[[t]]$`, is no longer read as a wikilink or tag (#1317). In VS Code this follows `markdown.math.enabled`.

  In `@foam/core`, `createMarkdownParser` takes a `math` option.

- A heading with a wikilink, such as `## See [[note]]`, shows its full text in the Outline view (#1810).
- A note's link to itself, such as `[[#my-section]]`, appears once in the Connections view instead of twice (#1801).
- In a virtual or browser workspace, Related Notes (AI) opens the right notes, and `foam-vscode.create-note` with a relative `notePath` creates the note in the workspace.

## 0.50.0

### Minor Changes

- The graph's controls panel stays out of the way:

  - The ✕ in its corner hides the panel, leaving a small button that brings it back; each view remembers whether its panel is shown (#1787)
  - **Reset view** is now an icon beside the ✕, shown only while the view differs from its configured settings
  - Right-clicking the graph no longer opens a Cut, Copy and Paste menu

## 0.49.0

### Minor Changes

- The graph is easier to read:

  - Tags are diamonds, placeholders dashed rings, and attachments and images hollow rings
  - Nodes are smaller and further apart; **Reset view** brings a view you adjusted to the new defaults
  - An open graph stops redrawing once it settles, so it no longer uses CPU while idle

- The graph remembers its display options, such as type filters, groups, sliders and label length, for each workspace and each named view:

  - **Reset view** at the bottom of the graph panel returns the open view to its configured settings
  - The Label Length control is now called Labels, and shortens placeholder labels too (#1205)
  - The `foam.graph.titleMaxLength` setting is removed; set the label length in the graph panel instead

  In `@foam/core`, `buildGraphData` no longer takes a `transformTitle` option.

- A template without a `filepath` now opens in an unsaved editor, and nothing is written until you save (#1243):

  - Foam asks for a title only when the template uses `FOAM_TITLE`, `FOAM_TITLE_SAFE` or `FOAM_SLUG`, and then saves the note as `<title>.md` in the new-note folder without asking where
  - `foam-vscode.create-note` with `text` and no `notePath` opens an unsaved editor too; add `notePath` to create a file
  - To keep creating a file straight away, give the template a `filepath`, as the built-in new note and new templates from Create New Template now do

  In `@foam/core`, `NoteTargetIntent`, `ProcessedTemplate` and `UnsavedNoteResult` are exported.

- Renaming a section updates every link to it, however the link is written (#1772, #1781):

  - Rename works from the heading, from the `#section` of a wikilink to it, or from the `#fragment` of a Markdown link to it, with the same result
  - Each link keeps its form: `[[note#My Section]]` and `[text](<note.md#My Section>)` get the new heading text, `[text](note.md#my-section)` gets the new slug
  - A heading keeps its formatting, indentation, `>` quote, closing `##` and `^anchor`, in VS Code and in `foam rename section`
  - Rename also works on links you haven't saved yet, and on `[[note#Section\|alias]]` in a table
  - Renaming from `[[note]]` renames the note itself, as renaming it in the explorer does

  A Markdown link to a heading's slug, such as `[text](note.md#my-section)`, now goes to that heading, embeds accept `![[note#my-section]]`, and a wikilink written with the slug is no longer flagged as an unknown section.

  In `@foam/core`, `HeadingEdit.getSectionAtPosition`, `FoamGraph.resolveLinks` and `MarkdownLink.getSectionRange` are added, and sections have a `labelRange`.

### Patch Changes

- A query filter with a field Foam doesn't know now matches no notes and shows a warning, instead of ignoring the field. The removed `expression` field matches nothing; use `jexl` instead.

  In `@foam/core`, the query filter type no longer has `expression`.

- Dependencies updated for security fixes (#1782).
- A `[[` left open earlier on a line no longer swallows the wikilink after it: in `see [[ syntax [[note]]`, only `[[note]]` is a link (#1780).

## 0.48.0

### Minor Changes

- `foam.files.ignore` is no longer read, in VS Code or the CLI. Move its globs to `foam.files.exclude`.

  In `@foam/core`, `foamConfigFromVsCodeSettings` no longer reads `foam.files.ignore`.

- The "Foam: Clear Cache", "Foam: Update Graph" and "Foam: Copy To Clipboard Without Brackets" commands are removed.

### Patch Changes

- Link completion works in VS Code's Markdown Editor (#1763, #1765):

  - Picking a note, section or block no longer ends with "The completion was inserted, but its follow-up command failed"
  - Notes in folders stay in the list as you type their name
  - With `foam.completion.linkFormat` set to `link`, the completed wikilink becomes a Markdown link

## 0.47.1

### Patch Changes

- Embedded notes (`![[note]]`) and `foam-query` results in the preview render with the rest of the preview's features again, such as syntax highlighting and other extensions' Markdown support (Mermaid diagrams, for example).
- Foam runs on VS Code 1.110 or later again, so it installs on Cursor and other editors based on older VS Code versions. Notes open in VS Code's Markdown Editor only where your editor has it.

## 0.47.0

### Minor Changes

- Daily notes go where the daily note template's `filepath` puts them, and otherwise to `journal/YYYY-MM-DD.md`, in VS Code and `foam daily` alike (#1759):

  - The deprecated `foam.openDailyNote.directory`, `filenameFormat`, `fileExtension` and `titleFormat` settings are no longer used. If yours would place or title a note differently, VS Code asks before creating it and offers to write a template that does what they did; `foam daily` stops with the same advice. `foam.openDailyNote.onStartup` is unchanged.
  - Without a template or those settings, VS Code now creates daily notes in `journal/` instead of the workspace root, and `foam daily` in `journal/` instead of `journals/`. Existing notes stay where they are, but `$FOAM_PREVIOUS_DAILY_NOTE` only looks in `journal/`.
  - Date snippets link to the file name the template gives the note, and a template using `${FOAM_DATE_FORMAT:...}` more than once gets each format.
  - `foam daily` now fills in `$FOAM_TITLE` and `$FOAM_PREVIOUS_DAILY_NOTE`, honours `foam.dateLocale`, and needs `--trust` to run a JavaScript template (`daily-note.js`).

  In `@foam/core`, `prepareDailyNote` and `dailyNoteRule` are exported. `getLegacyDailyNoteSettings` replaces `partsFromDailyNoteSettings` and the `getDailyNote*` config getters, and `resolveDailyNote` takes those settings as an argument.

- Notes open in the editor you associated with Markdown in `workbench.editorAssociations`, such as VS Code's Markdown Editor (#1742). Open Daily Note, Open Random Note and Show Similar Notes used to open the text editor regardless.

  Foam now requires VS Code 1.136 or later.

### Patch Changes

- Link, section and tag completion follow the rules Foam uses to read notes (#1757):

  - No link suggestions in frontmatter, after the `|` of a wikilink, or after an escaped `\[[`
  - `[[note #ta` completes a section, not a tag
  - Emoji tags such as `#❤️` complete
  - Frontmatter tags complete on any line of the `tags` value, not only within the first 50 lines
  - Picking a suggestion after `[[a [[b` replaces the right text

  In `@foam/core`, `completionAt` is exported.

- "Convert Wikilink to Markdown Link" handles links to a folder's index note, relative wikilinks and `[[#Section]]` links. With `foam.completion.linkFormat` set to `link`, picking a folder from completion no longer ends in a "Resource not found" error (#1744 - thanks @Morikko)
- A note deleted or moved while Foam was reading it no longer comes back under its old path, along with backlinks from a file that is gone (#1758).
- `foam.files.exclude` leaves out installed packages by default: `**/site-packages/**/*`, `**/.direnv/**/*`, `**/vendor/bundle/**/*` and `**/.yarn/**/*` (#1689). Python environments and similar folders were being indexed as thousands of notes since Foam stopped reading `files.watcherExclude`.
- Adding a missing heading, adding tags through the MCP server and reading template metadata now find frontmatter that follows blank lines, and no longer take a `---` that is never closed for frontmatter.
- The workspace load timings in Foam's log add up to the load time: reads running in parallel were counted many times over (#1689)
- Updating links on rename no longer corrupts notes that mix Windows and Unix line endings (#1733)
- The Orphans and Placeholders panels no longer freeze VS Code on every save in workspaces with many notes sharing a file name, such as `README.md` (#1689). `foam list orphans` and `foam list placeholders` are faster for the same reason.

  In `@foam/core`, `getOrphans` is exported and `FoamWorkspace` gains `getIdentifiers`.

- Markdown links that start with `/` and contain percent-encoded characters, such as `[Plan](/Planning%20System.md)`, resolve to the note instead of a placeholder (#1752 - thanks @tompscanlan)
- `[[folder]]` wikilinks in the Markdown preview link to the folder's index note, as Ctrl/Cmd+Click already did, instead of showing as a placeholder (#1749)
- Finding templates and saved queries searches only `.foam/templates` and `.foam/queries`, not the whole workspace (#1748)
- A long `[[` with no closing `]]` no longer stalls Foam for seconds while it reads the note (#1736)
- Foam no longer writes outside the workspace through symlinks or `..` (#1739). The CLI and MCP server refuse to create, overwrite, move or delete a file that lies outside the workspace once symlinks are resolved, with "Cannot write outside the workspace"; `foam daily` and `foam lint --fix` included. A note that is itself a symlink can still be moved or deleted. In VS Code, new notes follow the same rule in Restricted Mode.

  Moving or renaming a note now moves the file before updating the links to it, so a refused move leaves every note untouched.

## 0.46.0

### Minor Changes

- Templates and new notes work across the folders of a multi-root workspace (#1711):

  - A template `filepath` that starts with `/` and a folder's name creates the note in that folder: `/knowledge-base/inbox/idea.md` goes in `inbox/` inside `knowledge-base`. The same template works when that folder is opened on its own.
  - The `new-note` and `daily-note` templates are found in any workspace folder, checked in order.
  - **Foam: Create New Note From Template** uses the exact template you picked, and shows its folder when two templates share a name.
  - `$FOAM_PREVIOUS_DAILY_NOTE` looks for daily notes in the folder the template path names.

  In `@foam/core`, `findFirstTemplate` is exported and `FoamWorkspace` gains `resolveNoteUri`.

### Patch Changes

- Notes in a folder created, moved or renamed outside VS Code — by git, a sync tool or a file manager — are now picked up, and notes under a folder's old name no longer linger in the workspace.
- The Placeholders panel lists wikilink placeholders again, and no longer hides placeholders outside `foam.files.include` (#1702). `foam.placeholders.exclude` still applies.

  In `@foam/core`, `PlaceholderMatcher` is exported.

## 0.45.0

Thank you to @Sherlock290 for the embed fixes in this release, including math rendering in embedded notes.

### Minor Changes

- New `foam.footnotes.enable` setting (#1705). Set it to `false` when another
  extension, such as Markdown Footnotes or Markdown Extended, already handles
  footnotes: the preview no longer renders a second, empty footnotes section, and
  Foam's footnote hover, go-to-definition and highlighting are turned off. The
  preview picks up the change after a window reload. The HTML export always keeps
  footnotes.
- a4f170e: New `FOAM_PREVIOUS_DAILY_NOTE` template variable: in a daily note template it
  expands to the identifier of the most recent daily note that exists before the
  one being created, skipping gaps like weekends, so
  `[[$FOAM_PREVIOUS_DAILY_NOTE]]` links to it and
  `${FOAM_PREVIOUS_DAILY_NOTE:nothing yet}` supplies a fallback for the first
  daily note. It only works when the daily note path spells out year, month and
  day in numbers (#1706).

### Patch Changes

- `.git`, `.hg`, `.svn`, `.DS_Store` and `Thumbs.db` are now always excluded from
  the workspace, whatever `foam.files.exclude` says. Because `foam.files.exclude`
  is a list, setting it to add a pattern of your own used to replace the built-in
  excludes and pull those paths back in.
- Embeds and `foam-query` content cells show the right part of the note (#1716,
  #1718):

  - Whole-note embeds no longer render the note's frontmatter as a horizontal
    rule followed by a heading
  - `content` embeds keep the whole note body: previously they kept only the
    first section and always dropped its first line
  - The title removed by `content` embeds and the `foam-query` `content` field is
    the note's first H1, wherever it sits — also below a comment or badge, and
    including the underline of a setext (`===`) heading. A note whose first
    heading is an H2 keeps it
  - `section[Label]` cells no longer leave a setext heading's underline behind
  - An indented code block right after the frontmatter keeps its indentation

  In `@foam/core`, `Section` gains a `headingRange` covering just the heading
  lines, and `stripFrontMatterAndTitle` is exported.

- Math in an embedded note (`![[note]]`) and in `foam-query` body cells now
  renders with KaTeX, like it does in the note itself, instead of showing the
  formula source (#1717). This relies on VS Code's built-in Markdown Math
  extension; with it disabled, embeds render as before.
- Exported notes no longer repeat their title or leak frontmatter (#1719). Both
  the HTML report and `foam export` to Starlight now drop the note's first H1
  when it is the title, including a setext H1 or one below a comment, and keep it
  when a different frontmatter `title` replaces it. The Starlight homepage no
  longer gets two frontmatter blocks, and notes with CRLF line endings or a `...`
  frontmatter closer are handled.

  In `@foam/core`, `ExportedNote` gains `body`: the exported markdown without the
  frontmatter and title heading.

- b108125: Correctness and lifecycle fixes from the core model review:

  - Files whose names differ only by case no longer overwrite each other in the
    workspace index (silent data loss on case-sensitive filesystems)
  - The incremental graph now re-resolves links that a newly added note wins by
    identifier or directory-index priority, staying equivalent to a full rebuild
  - Rename edits can no longer corrupt files: duplicate definition edits are
    deduplicated, partially overlapping edits are rejected, and a single
    unparsable link skips that link instead of aborting the rename
  - Tag ranges are computed correctly for frontmatter tags that are substrings
    of other tags and for hashtags on continuation lines of multi-line
    paragraphs; quoted "tags" frontmatter keys are recognized
  - Published static-site graph JSON no longer includes raw note frontmatter,
    only allowlisted presentation keys (color, type)
  - Uppercase attachment extensions (photo.PNG) are classified like their
    lowercase counterparts; rapid successive changes to one file can no longer
    leave stale content in the workspace; disposal no longer leaks FoamTags,
    resource providers, or graph-webview registrations; one failing feature no
    longer aborts the whole extension activation

- 6a645fa: Fixed notes disappearing from the workspace index when their folder is moved or
  renamed in the Explorer ([#1696](https://github.com/foambubble/foam/issues/1696)).
  The notes were dropped from the Notes Explorer, graph, backlinks, `foam-query`
  and wikilink resolution, under both the old and the new path, and only a window
  reload brought them back. Because the entries were gone, moving the same folder
  a second time also silently stopped updating any links pointing into it.

  A directory rename now migrates the index itself instead of relying on file
  watcher events that a directory-granularity rename may never produce: the
  affected notes are re-indexed under their new paths as part of the rename, on
  every platform. Index migration also no longer depends on the
  `foam.links.sync.enable` setting.

  Include/exclude matching now evaluates the globs directly rather than looking
  paths up in a snapshot of the workspace file listing, which could go stale and
  never recover. Matching is case-insensitive and covers dot-directories, mirroring
  how `workspace.findFiles` behaves today, and the VS Code extension and the CLI
  now share one matcher implementation.

- 97b82e4: Foam no longer treats VS Code's `files.watcherExclude` as a reason to skip files
  when loading the workspace. That setting means "don't spend CPU watching this",
  not "this is not part of my workspace" — and VS Code already applies it to
  recursive watchers itself, so honouring it here bought no CPU saving while
  silently dropping those notes from the index entirely: no backlinks, no
  placeholders, and no way to get them back short of changing the setting. To keep
  a folder out of Foam, use `foam.files.exclude`, which is unchanged. This also
  brings the extension back in line with `@foam/cli`, which never applied
  `files.watcherExclude`.
- e4b3b24: Fixed newly added images not being picked up until the window was reloaded
  ([#1697](https://github.com/foambubble/foam/issues/1697)). Since 0.44.3 the file
  watcher was scoped to note and attachment extensions, but it read the extension
  list straight from `foam.files.attachmentExtensions` — whose default carries no
  image types, because images are treated as attachments unconditionally. Pasting
  an image therefore created a file Foam never saw: no hover preview, no embed in
  the Markdown preview, and no removal from the graph when the image was deleted
  or renamed. The watcher now derives its extensions from the attachment provider,
  so the two can no longer disagree.
- 6ac7ded: `isWithinPath` now compares Windows drive paths case-insensitively, matching
  what `FoamWorkspace` already did for its own root matching. The two helpers
  answer the same question — "is this path inside that one?" — but only the
  workspace one allowed for a drive letter whose case differs between VS Code
  and Node, which is a case the codebase already knew it could not trust.

  The exact comparison reached four places: the check that a new note is inside
  the workspace, `getRootUriFor` (which picks the root for `.foam/trash` and for
  workspace-relative paths), the MCP server's path serialisation, and the export
  asset filter. On Windows a drive-case mismatch could make each of them decide
  a path was outside the workspace when it was not.

- 05b8a96: Note creation is now defined once in `@foam/core` and shared by the VS Code
  commands (create note, daily notes), the CLI and the MCP server. The check
  that a new note stays inside the workspace — including on every retry path
  proposed while handling an existing file, and after a template has set its
  own `filepath` — now lives in a single place.

  Behavior changes that come with it:

  - The VS Code create-note command resolves template content once. Passing
    `FOAM_SELECTED_TEXT` as a variable no longer appends the selected text
    twice.
  - Foam variables in the content returned by a JavaScript template are
    resolved in the CLI and MCP server as well, not only in VS Code.
  - `foam note create --dir <dir>` (and the MCP `create_resource` `dir`
    argument) is honored when the `new-note.md` template sets no `filepath`;
    it used to be ignored in that case.
  - A daily-note directory configured as an absolute path outside the
    workspace is used as such when a `daily-note.md` template sets no
    `filepath`, matching the behavior without a template. It used to be
    re-rooted inside the workspace.

- 466ad05: Fixes to note creation and folder renames, found by re-enabling the foam-vscode
  integration suite:

  - `create-note` no longer fails with `path.startsWith is not a function` when
    given a URI, and the workspace no longer throws `reference.split is not a
function` when looked up by one. Both accept a URI-like object but narrowed on
    `instanceof URI`, which does not hold for a URI that crosses into the extension
    bundle's inlined copy of `@foam/core`. The other `string | URI` narrowings in
    `URI` itself now discriminate on the string too
  - Renaming a folder keeps its notes in the index without a gap: they are re-keyed
    under the new path as the rename completes, instead of being removed and
    re-read asynchronously, which briefly left them indexed under neither path
  - Renaming the same folder twice in a row now updates the wikilinks both times.
    The files rewritten by the first rename are re-indexed, and the work is
    registered as a rename participant so it completes before the rename lands
    rather than racing whatever comes next
  - A note inside a renamed folder that linked to a sibling by a path-qualified
    wikilink kept its old link in the index: the rename re-keyed a copy of the
    note taken before its links were rewritten, so the backlink disappeared until
    the file was next read. The file on disk was always correct
  - Deleting a path that is already gone no longer brings down the extension host
    with an unhandled `EntryNotFound` rejection, and neither does renaming one

- 528a091: The "Create daily note template" button now writes the template to the folder
  configured in `foam.templates.folder`, instead of always to `.foam/templates`.

  With a custom templates folder the scaffolded file landed where Foam never
  looks for it, so the "No daily note template found" warning came back every
  time and the file appeared somewhere the user had not configured.

- 1042c53: Foam query `path` and `folder` fields are now workspace-relative, as documented,
  instead of exposing the absolute filesystem path. Previously a workspace at
  `C:\Docs` (or `/home/me/notes`) rendered `/C:/Docs/test/file.md` instead of
  `/test/file.md`. The `path:` filter, the `"/regex/"` shorthand, and `jexl`'s
  `resource.path` now match against the same workspace-relative path, so anchored
  patterns like `path: "^/projects/"` behave identically on every OS. (#1698)

## 0.44.6

Thank you to @rfreytag for reporting the security issues resolved in this release.

### Patch Changes

- Keep note creation inside the workspace in Restricted Mode. A template
  `filepath` that resolves outside the workspace roots (e.g. via `../`) is now
  refused when the workspace is untrusted, so opening an unfamiliar workspace
  can't turn note creation into a write — or, via the `overwrite` strategy, a
  delete — anywhere on disk. Trusted workspaces are unchanged: templates are the
  user's own there, and filing a note into a sibling directory keeps working.
  This mirrors the containment `@foam/core`'s `noteCreate` already applies to the
  CLI and MCP.
- bb903f9: Make the `@foam/core` barrel bundler-safe for non-Node runtimes (browsers,
  React Native):

  - The exports that execute user-supplied JavaScript via Node's `vm` —
    `TemplateLoader`, `resolveDailyNote`, `noteCreate`, `renderJsQuery` — moved
    out of the main barrel to the new **`@foam/core/scripting`** subpath
    (published as `foam-core/scripting`). Migration: change the import
    specifier; the APIs are unchanged.
  - Platform detection rewritten as a pure, tested `detectPlatform()`
    (exported, along with `isReactNative`). Fixes Node ≥ 21 being misclassified
    as web (Node now ships a global `navigator`). The previously exported but
    unused `isIOS`, `locale`, `Platform`, `Language`, `translationsConfigFile`,
    `isElectronSandboxed` and `globals` are removed.
  - `stripFrontMatter` no longer uses gray-matter, which requires Node's
    `Buffer` at call time. Behavior change: an unclosed opening `---` delimiter
    is no longer treated as frontmatter (gray-matter would swallow the whole
    document).
  - New portability gate in the build: the public barrel must type-check with
    no Node and no DOM types (`tsconfig.portability.json`).

  `foam-vscode` and `@foam/cli` are bumped because they bundle `@foam/core`.

- The exported HTML report now carries a Content Security Policy that allows
  only its own nonce'd script. Note content is rendered with raw-HTML
  passthrough, so previously a `<script>` or inline `on*=` handler written into
  a note would run in the browser of whoever opened the shared report. Styling,
  images and links are unaffected — the policy restricts scripts only.
- Correct the Restricted Mode capability description. It previously claimed "No
  expressions are allowed in filters", but `jexl` filter expressions are in fact
  evaluated in untrusted workspaces — Jexl is sandboxed by design (no file
  system, network, or host access), so this is intended and safe. The
  description now accurately states that JavaScript queries (`foam-query-js`) and
  JavaScript templates are disabled while sandboxed Jexl filters still run.
- Moved `EventLoopMonitor` and `formatMemoryUsage` from foam-vscode into
  `@foam/core` (exported from the barrel). They were host-agnostic by
  construction — `process` feature-detected, `unref` optional-chained — and
  belong next to `LoadProfiler` so the CLI can produce the same load report as
  the extension. No behavior change. `foam-vscode` and `@foam/cli` are bumped
  because they bundle `@foam/core`.
- 7b50c54: Added a workspace load report to help diagnose slow startups (#1689). The Foam
  output log now breaks the load time down into file reads, markdown parsing and
  unaccounted time, along with parser cache hit rate, extension host event loop
  lag, and the slowest notes to parse.
- Scope hover-tooltip trust to Foam's own commands. Tooltips built from note
  content previously set `MarkdownString.isTrusted = true`, which makes every
  `command:` link in the rendered markdown clickable — including dangerous
  built-ins such as `workbench.action.terminal.sendSequence`. A note in a shared
  or cloned workspace could disguise a one-click arbitrary-command link. Trust is
  now restricted to an allowlist (`foam-vscode.open-resource`,
  `foam-vscode.create-note`); every other `command:` link renders inert.
- be76f9e: Fixed Foam variables being duplicated when used as defaults for mirrored
  snippet tabstops (#1215).
- Image size parameters in embeds are now validated before being written into
  the image's `style` attribute. Only plain CSS dimensions are accepted, so a
  value carrying a quote can no longer break out of the attribute. All
  documented forms (`300`, `50%`, `300x200`, `400px`, `2em`) are unchanged;
  undocumented keywords such as `auto` are dropped.

## 0.44.5

### Patch Changes

- [#1693](https://github.com/foambubble/foam/pull/1693) [`5c5d89d`](https://github.com/foambubble/foam/commit/5c5d89d2cdbc13a2c5c72de9efc65001c0e69d9e) Thanks [@riccardoferretti](https://github.com/riccardoferretti)! - Attachment and image links now honor `workbench.editorAssociations` at every settings scope (including user-level and profile-propagated settings) ([#1675](https://github.com/foambubble/foam/issues/1675)). Wikilinks and reference-style links open through the `vscode.open` command — the same mechanism used by the built-in Markdown extension — while direct markdown links defer entirely to the built-in Markdown extension instead of shadowing its links. Clickable link ranges now match VS Code's styling of markdown links: wikilinks no longer include the surrounding brackets, full reference links (`[text][ref]`) cover only the reference label, and collapsed/shortcut reference links cover the text.

## 0.44.4

### Patch Changes

- perf(vscode): cache markdown content reads in tree views, hovers, and link completion

  Tree views (connections, notes explorer, tags explorer, placeholders) were
  reading the entire file once per connection — not per file — on every
  refresh, with each read paying a filesystem RPC round-trip to the VS Code
  main process. Content is now served from a workspace-event-invalidated LRU
  cache shared by all tree views, so a refresh reads each unique file at most
  once and unchanged files are not re-read on subsequent refreshes (e.g. when
  switching tabs).

  The same cache now also serves the link hover preview and the completion
  item preview, which used to re-read the target note on every hover and
  every completion resolve.

## 0.44.3

### Patch Changes

- Fixed extra line breaks being inserted between generated link reference definitions ([#1687](https://github.com/foambubble/foam/pull/1687)).

- Performance: wikilink pipes are now encoded once per render instead of once per table-rule invocation, speeding up preview rendering of notes with many wikilinks ([#1689](https://github.com/foambubble/foam/pull/1689)).

- Performance: the file watcher now only tracks note and attachment file types, and honors VS Code's `files.watcherExclude` setting. Previously Foam watched every file in the workspace, so unrelated churn (e.g. `node_modules` on a large monorepo) generated a constant stream of events. This significantly reduces background CPU and battery usage on large workspaces ([#1668](https://github.com/foambubble/foam/issues/1668)).

## 0.44.2

### Patch Changes

- Internal: Upgraded to Lerna 8, bumped grouped npm/yarn dependencies ([#1680](https://github.com/foambubble/foam/pull/1680)), and updated documentation links to foam.md.

- Attachment links now honor `workbench.editorAssociations`, so files open in the editor you configured for their type ([#1675](https://github.com/foambubble/foam/issues/1675)).

- Performance: sharded the parser cache into per-bucket files under the extension storage so only changed notes are re-persisted, fixing startup and typing lag on large workspaces ([#1681](https://github.com/foambubble/foam/pull/1681)).

## 0.44.1

### Patch Changes

- Tweak rendering of embedded notes in the preview ([#1661](https://github.com/foambubble/foam/issues/1661))

- Fix bug where Connections panel settings were not persisted across sessions ([#1647](https://github.com/foambubble/foam/issues/1647))

- Consolidate panel commands, icons, and sorting; add a toggle in the Connections panel to switch between all connections and notes-only

## 0.44.0

### Minor Changes

- Added support for saved queries (CLI and MCP) and Smart Folders (VS Code) — the new Smart Folders panel lets you view a subset of your notes via saved filters, using the same query syntax as `foam-query` blocks ([#462](https://github.com/foambubble/foam/issues/462))

### Patch Changes

- Improved heuristic for detecting the active editor so features like related notes, placeholders, and the graph webview track the right note more reliably ([#1635](https://github.com/foambubble/foam/issues/1635))

- JavaScript code in templates and queries now requires a trusted context (e.g. a trusted workspace) — the previous sandbox did not actually isolate execution and has been removed

- Internal: Report the number of user templates in telemetry and simplified the activation flow

## 0.43.1

### Patch Changes

- Fix `Checking for Markdown links to update` running on every Markdown file edit by no longer blocking the event handler on the user notification ([#1666](https://github.com/foambubble/foam/issues/1666)).

## 0.43.0

### Minor Changes

- Added anonymous usage telemetry to help prioritize improvements. See the telemetry documentation for the full event schema and how to opt out ([#1664](https://github.com/foambubble/foam/issues/1664)).

### Patch Changes

- Internal: Lowered a noisy bootstrap log from warning to debug.

- Performance: speed up workspace file scans on large workspaces, addressing extension-host stalls reported in [#1624](https://github.com/foambubble/foam/issues/1624).

  - `fromVsCodeUri` is ~5× faster
  - The matcher's file listing skips per-file deduplication when a folder has a single include pattern.

## 0.42.0

### Minor Changes

- `foam-query` blocks can now select note content as a field: `body` (full text with the H1 title kept), `content` (without the title), and `section[Label]` (the content of a named section, heading stripped).

### Patch Changes

- Updated the default value of `foam.files.exclude` to cover common build, cache, and virtual-env directories.

## 0.41.0

### Minor Changes

- Renamed the "workspace janitor" feature to "workspace lint", including commands and documentation

## 0.40.4

### Patch Changes

Fixes and Improvements:

- Fix wikilink embed handling, including self-referencing embeds ([#1642](https://github.com/foambubble/foam/issues/1642))

Internal:

- Avoid spread operator in editor service to fix an error in certain VS Code environments ([#1645](https://github.com/foambubble/foam/issues/1645))
- @foam/core@0.41.1

## 0.40.3

Internal:

- Consolidated release scripts and updated developer documentation
- Added a `commands/` module to `@foam/core` exposing high-level workspace operations (`listNotes`, `listTags`, `listOrphans`, `listDeadends`, `listPlaceholders`, `linksData`, `outlineData`, `searchWorkspace`, `noteShowData`, `noteCreate`, `noteMove`, `noteDelete`, `renameNote`, `renameTag`, `renameSection`, `renameBlock`, `resolveNote`, frontmatter helpers). The CLI and VS Code extension now consume these shared functions instead of maintaining parallel implementations

## 0.40.0

Features:

- Foam CLI: interact with your workspace from the terminal without VS Code (`foam lint`, `foam list`, `foam note`, `foam daily`, `foam links`, and more) (#1636)

Internal:

- Extracted `@foam/core` and `@foam/graph-view` as standalone Yarn workspace packages (#1634)

## 0.39.0

Features:

- Added ability to publish Foam docs as a site via Astro integration (#1627)
- Added "What's New" notification to surface release highlights to users
- Major improvements to `foam-graph` component: standalone lib build, graph focus, backlink panel, node/link state extraction, show/hide controls (#1632)

Fixes and Improvements:

- Fix symlink support by augmenting file watcher with `onDidSaveTextDocument` (#1630)
- Reintroduce support for ISO week in date variables (#1629)
- Reference current resource in `foam-query` (#1625)

## 0.38.1

Fixes and Improvements:

- Added `Section.level` in `Resource` model
- Improved parsing of sections with space in name
- Re-enabled generate headings for janitor

Internal:

- Major refactoring of code in preparation to better isolate VS Code specific integration from core business logic
- Unified janitor's interface, rules, and result model
- Updated libraries (force-graph v. 1.51.4 supports negative particle movement speed)

## 0.38.0

Features:

- Support for node groups in graph view

Fixes and Improvements:

- Added support for modeling external links
- Direct navigation via wikilink restored (#1294)

## 0.37.0

Features:

- Added support for footnotes

Fixes and Improvements:

- Rework graph view controls panel
- Improve graph hover interaction
- Improve link reference definitions management

## 0.36.0

Features:

- Add support for footnotes in markdown preview
- Various improvements to notes explorer, including filtering

Fixes and Improvements:

- Fix `foam.graph.style` settings being silently ignored in the graph view (#1620)
- Fix parsing of YAML properties with non-simple keys (#1615)
- Restore graph webview content on VS Code reopen

Internal:

- Migrate from Jest to Vitest (#1612)
- Refactor: extract janitor from core to top-level domain
- Update dependencies (#1619, #1623)

## 0.35.0

Fixes and Improvements:

- Fix graph crash when switching editors after closing the graph panel (#1608)
- Add color-by-type mode to graph view, grouping custom note types by distinct auto-generated colors (now the default)
- Display tags with `#` prefix in graph view

Internal:

- Update dependencies (#1609)

## 0.34.0

Features:

- Allow configuring a custom template directory (#1437)
- Add `FOAM_DATE_FORMAT` template variable for custom date formatting (#1315)

Fixes and Improvements:

- Restore tag filter in graph view (#1598)
- Improve foam-query rendering and available fields
- Fix double blank lines when updating link reference definitions (#1601)

## 0.33.0

Features:

- Add `foam-query` code blocks: embed dynamic, auto-updating note lists, tables, and counts in the Markdown preview (#1597)
- Support renaming directories — wikilinks are updated when a folder is renamed (#1143)

Fixes and Improvements:

- Fix ctrl-click on links to files inside `.foam/` directory creating a new note instead of opening the file (#1589)
- Improved wikilink embeds

## 0.32.0

Features:

- Added support for block-level identifiers, enabling `[[note#^id]]` and `![[note#^id]]` links and embeds (#1593)
- Directory links now resolve to index files (e.g. `[[bar]]` resolves to `bar/index.md` or `bar/README.md`) (#1591)

Fixes and Improvements:

- Don't create a new note when a markdown link targets an existing file (#1379)
- Delegate markdown link syncing on file move/rename to VS Code built-in (#1069)

## 0.31.0

Fixes and Improvements:

- Fixed workspace-relative filepath resolution (#1537, #1590)

Internal:

- Rewrote graph webview from vanilla JavaScript to TypeScript using Lit web components
- Extracted graph webview as `@foam/graph`, a standalone publishable web component

## 0.30.0

Fixes and Improvements:

- Fixed decoding of HTML entities (#1483)
- Added support for locale in date variables (#1566)
- Added support for renaming headers (#1588)
- Fixed removal of Foam frontmatter section from templates on Windows (#1575)
- Added foam.graph.navigateToPreview setting (#684)

## 0.29.2

Fixes and Improvements:

- Fixed FOAM_CURRENT_DIR to use posix style paths (#1573)
- Fixed highlight of alias in wikilinks (#1451)
- Fixed excessive blank lines in link reference definitions (#1558, #1561)
- Added node color mode dropdown in graph with options: 'none', 'Directory' (#1570)
- Added appearance panel in graph webview (#1555)
- Added forces panel in graph (#1554)
- Added selection panel in graph (#1556)

## 0.29.1

Fixes and Improvements:

- Load graph in code server (#1400)
- Don't treat text in single brackets as links/placeholders if missing a ref (#1545, #1546)
- Added option to show graph on startup (#1542)
- Added include patterns for Foam notes (#1550, #1422)
- Added support for emoji variants in tags (#1536, #1549)
- Added support for wikilink with aliases within tables (#1544, #1552)

## 0.29.0

Fixes and Improvements:

- Improved support for wikilink references (#1531, #1116, #1504)
- Improved tag search to include YAML tags (#1530, #1516)
- Improved template filepath sanitization (#1533)
- Added FOAM_DATE_WEEK_YEAR (#1532 - thanks @ChThH)
- Fixed graph panel moving when revealed - graph now stays in its current location (#1540)

## [0.28.3] - 2025-10-03

Fixes and Improvements:

- Fixed sanitation of filepath for templates (#1529 #1526)

## [0.28.2] - 2025-10-01

Fixes and Improvements:

- Fixed build for web extension (#1523)

## [0.28.1] - 2025-09-25

Fixes and Improvements:

- Removed duplicate links in dataviz graph (#1511 - thanks @Tenormis)
- Use letter case to further disambiguate note identifiers (#1519, #1303)
- Sanitize `filepath` before creating note from template (#1520, #1216)

## [0.28.0] - 2025-09-24

Features:

- Added workspace symbols for note aliases (#1461)
- Added tag navigation and peek (#1510)
- Added support for tag refactoring (#1513)
- Added support for wikilink images styling (#1514)

Fixes and Improvements:

- Added support for image link title attribute (#1514)
- Exposing FOAM_DATE_DAY_ISO variable (#1512 - thanks @ChThH)

## [0.27.7] - 2025-09-13

Features:

- Added `FOAM_DATE_DAY_ISO` template variable for ISO weekday number (1-7, Monday=1)

Fixes and Improvements:

- Fixed root-path relative links opening new notes instead of existing files (#1505)

## [0.27.6] - 2025-09-13

Fixes and Improvements:

- Fixed URI handling across scheme/authority (fixes #1404)

## [0.27.5] - 2025-09-06

Features:

- Added `FOAM_CURRENT_DIR` template variable for explicit current directory context (#1507)

## [0.27.4] - 2025-09-05

Fixes and Improvements:

- Fixed double template application when using absolute `filepath` properties (#1499)

## [0.27.3] - 2025-09-05

Fixes and Improvements:

- Improved timezone handling for create-note when passing string date
- Added debugging for daily note issue (#1505, #1502, #1494)
- Deprecated daily note settings (use daily-note template instead)

## [0.27.2] - 2025-07-25

Fixes and Improvements:

- Ensure absolute paths used in create-note command are relative to workspace
- Improved Windows path handling in URIs

## [0.27.1] - 2025-07-24

Fixes and Improvements:

- Fixed handling of daily note template on Windows machines (#1492)

## [0.27.0] - 2025-07-23

Features:

- Introduced a unified note creation engine supporting both Markdown and JavaScript templates

Internal:

- Improved testing framework by creating a mocked VS Code environment

## [0.26.12] - 2025-06-18

Fixes and Improvements:

- Fix YAML parsing (#1467)
- Improved regex parsing (#1479 - thanks @s-jacob-powell)

## [0.26.11] - 2025-04-19

Fixes and Improvements:

- Support for custom fonts in graph view (#1457 - thanks @Tenormis)

## [0.26.10] - 2025-03-29

Fixes and Improvements:

- General improvment of wiki embeds (#1443)

## [0.26.9] - 2025-03-29

Fixes and Improvements:

- Defensive get of link object ID in graph (#1438)

Internal:

- Updated `force-graph` library

## [0.26.8] - 2025-03-14

Fixes and Improvements:

- Tag hierarchy now visible in graph (#1436)
- Improved Notes Explorer layout

## [0.26.7] - 2025-03-09

Fixes and Improvements:

- Improved parsing of tags (fixes #1434)

## [0.26.6] - 2025-03-08

Fixes and Improvements:

- Improved graph based navigation when running in virtual workspace
- Improved wikilink embeds and fixed cycle detection issue (#1430)
- Added links in tags to navigate to corresponding tag explorer item (#1432)

Internal:

- Renamed branch from `master` to `main`

## [0.26.5] - 2025-02-21

Fixes and Improvements:

- Improved handling of virtual FS URIs (#1426)

## [0.26.4] - 2024-11-12

Fixes and Improvements:

- Improved handling of virtual FS URIs (#1409)

## [0.26.3] - 2024-11-12

Fixes and Improvements:

- Finetuned use of triemap (#1411 - thanks @pderaaij)

## [0.26.2] - 2024-11-06

Fixes and Improvements:

- Performance improvements (#1406 - thanks @pderaaij)

## [0.26.1] - 2024-10-09

Fixes and Improvements:

- Fixed issue with Buffer in web extension (#1401 - thanks @pderaaij)

## [0.26.0] - 2024-10-01

Features:

- Foam is now a web extension! (#1395 - many thanks @pderaaij)

## [0.25.12] - 2024-07-13

Fixes and Improvements:

- Improved YAML support (#1367)
- Added convesion of wikilinks to markdown links (#1365 - thanks @hereistheusername)
- Refactored util and settings code

## [0.25.11] - 2024-03-18

Fixes and Improvements:

- Actually fixed bug in graph computation (#1345)

## [0.25.10] - 2024-03-18

Fixes and Improvements:

- Fixed bug in graph computation (#1345)

## [0.25.9] - 2024-03-17

Fixes and Improvements:

- Improved note creation from placeholder (#1344)

## [0.25.8] - 2024-02-21

Fixes and Improvements:

- Upgraded dataformat to improve support for daily note naming (#1326 - thanks @rcyeh)

## [0.25.7] - 2024-01-16

Fixes and Improvements:

- Modifies url encoding to target only the filename and skip spaces (#1322 - thanks @MABruni)
- Minor tweak to quick action menu with suggestions for section name

## [0.25.6] - 2023-12-13

Fixes and Improvements:

- Fixed wikilink definition encoding (#1311 - thanks @MABruni)

## [0.25.5] - 2023-11-30

Fixes and Improvements:

- Using note title in preview (#1309)

## [0.25.4] - 2023-09-19

Fixes and Improvements:

- Added support for linking sections within same document (#1289)
- Fixed note embedding bug (#1286 - thanks @badsketch)

## [0.25.3] - 2023-09-07

Fixes and Improvements:

- Fixed incorrect handling of embedding of non-existing notes (#1283 - thanks @badsketch)
- Introduced Note Embedding Sytanx (#1281 - thanks @badsketch)
- Attachments are not considered when computing orphan notes (#1242)

## [0.25.2] - 2023-09-02

Fixes and Improvements:

- Added content-only embed styles (#1279 - thanks @badsketch)
- Added expand-all button to tree views (#1276)

## [0.25.1] - 2023-08-23

Fixes and Improvements:

- Added support for path parameter in filter (#1250)
- Added grouping and filtering to tag explorer (#1275)
- Added new setting to control note embedding (#1273 - thanks @badsketch)
- Added last week's days to snippets (#1248 - thanks @jimgraham)

Internal:

- Updated jest to v29 (#1271 - thanks @nicholas-l)
- Improved test cleanup and management (#1274)

## [0.25.0] - 2023-06-30

Features:

- Support for multiple extensions and custom default extension (#1235)
- Added `FOAM_TITLE_SAFE` template variable (#1232)

Fixes and Improvements:

- Connections panel tweaks (#1233)

## [0.24.0] - 2023-05-19

Features:

- Converted backlinks panel into more general connections panel (#1230)

Internal:

- Improved janitor code (#1228)
- Refactored code related to tree view panels (#1226)
- Lint and cleanup (#1224)

## [0.23.0] - 2023-05-06

Features:

- Added notes explorer (#1223)

Fixes and Improvements:

- Enabled tag completion in front matter (#1191 - thanks @jimgraham)
- Various improvements to tree views (#1220)

## [0.22.2] - 2023-04-20

Fixes and Improvements:

- Support to show placeholders only for open file in panel (#1201, #988)
- Show note block in panels on hover preview (#1201, #800)
- Show tag references within tag explorer (#1201)
- Improved structure of view related commands (#1201)
- Ignore `.foam` directory

## [0.22.1] - 2023-04-15

Fixes and Improvements:

- Allow the `#` char to trigger tag autocompletion (#1192, #1189 - thanks @jimgraham)

## [0.22.0] - 2023-04-15

Fixes and Improvements:

- Added support for deep tag hierarchy in Tag Explorer panel (#1134, #1194)
- Consolidated and improved Backlinks, Placeholders and Orphans panels (#1196)
- Fixed note resolution when using template without defined path (#1197)

## [0.21.4] - 2023-04-14

Fixes and Improvements:

- Fixed issue with generated daily note template due to path escape (#1188, #1190)

## [0.21.3] - 2023-04-12

Fixes and Improvements:

- Fixed relative path from workspace root in templates (#1188)

## [0.21.2] - 2023-04-11

Fixes and Improvements:

- Fixed embed with relative paths (#1168, #1170)
- Improved multi-root folder support for daily notes (#1126, #1175)
- Improved use of tag completion (#1183 - thanks @jimgraham)
- Fixed relative path use in note creation when using templates (#1170)

Internal:

- Sync user docs with foam-template docs (#1180 - thanks @infogulch)

## [0.21.1] - 2023-02-24

Fixes and Improvements:

- Fixed note creation from placeholder (#1172)

## [0.21.0] - 2023-02-16

Features:

- Added support for filters for the `foam-vscode.open-resource` command (#1161)

## [0.20.8] - 2023-02-10

Internal:

- Updated most dependencies (#1160)

## [0.20.7] - 2023-01-31

Fixes and Improvements:

- Inform the user that directory renaming is not supported (#1143)
- Fixed extra `web` directory in published extension (#1152 - thanks @piousdeer)

## [0.20.6] - 2023-01-21

Fixes and Improvements:

- Updated minimum VS Code version to 1.70.0 (#1140)
- Fixed preview links with sections (#1135 - thanks @badsketch)
- Added setting for creating new notes in root or current dir (#1142)

## [0.20.5] - 2023-01-04

Fixes and Improvements:

- Fixed entry count in orphan, placeholder, tags-explorer panels (#1131 - thanks @badsketch)

## [0.20.4] - 2023-01-04

Fixes and Improvements:

- Added support for emoji tags (#1125 - thanks @badsketch)

## [0.20.3] - 2022-12-19

Fixes and Improvements:

- Show number of entries in title for orphan, placeholder, tag treeviews

## [0.20.2] - 2022-10-26

Fixes and Improvements:

- Creating new note uses default template when none is provided (#1094)

Internal:

- Changed matcher implementation to remove dependency on micromatch/glob
- Removed unnecessary dependencies and assets from extension

## [0.20.1] - 2022-10-13

Fixes and Improvements:

- Improved support for daily notes in multi root workspace (#1073)
- Create note from placeholder using template (#1061 - thanks @Dominic-DallOsto)
- Improved support for globs in multi root workspace (#1083)

## [0.20.0] - 2022-09-30

Features:

- Added `foam-vscode.create-note` command, which can be very customized for several use cases (#1076)

Fixes and Improvements:

- Removed `+` as a trigger char for date snippets
- Improved attachment support (#915)
- Improved error handling when starting Foam without an open workspace (#908)
- Added support for opening non-text files via wikilink (#915)
- Dataviz: now clicking is enough to open a link from the graph
- Dataviz: clicking on images/attachments will open them

## [0.19.5] - 2022-09-01

Fixes and Improvements:

- Added `FOAM_DATE_WEEK` variable (#1053 - Thanks @dmurph)
- Fixed extension inclusion when generating references for attachments
- Link completion label can be note title as well as path (#1059)
- Images and attachments are not shown by default in graph view (#1056)

## [0.19.4] - 2022-08-07

Fixes and Improvements:

- Fixed note embed in preview (#1052)

## [0.19.3] - 2022-08-04

Fixes and Improvements:

- Image embeds fixed in preview (#1036)

## [0.19.2] - 2022-08-04

Fixes and Improvements:

- Added support for angle markdown links (#1044)
- Filter out invalid file name chars when creating note (#1042)

Internal:

- Reorganized docs (#1031, thanks @infogulch)
- Fixed documentation links (#1046)
- Preview code refactoring

## [0.19.1] - 2022-07-11

Internal:

- Introduced cache for markdown parser (#1030)
- Various code refactorings

## [0.19.0] - 2022-07-07

Features:

- Support for attachments (PDF) and images (#1027)
- Support for opening day notes for other days as well (#1026, thanks @alper)

## [0.18.5] - 2022-06-29

Fixes and Improvements:

- Support for `alias` YAML property to define note alias (#1014 - thanks @lingyv-li)

Internal:

- Improved extension bundling (#1015 - thanks @lingyv-li)
- Use `vscode.workspace.fs` instead of `fs` (#1005 - thanks @joshdover)

## [0.18.4] - 2022-06-03

Fixes and Improvements:

- move past `]]` when writing wikilinks (#998 - thanks @Lauviah0622)
- highlight improvements (#890 - thanks @memeplex)

## [0.18.3] - 2022-04-17

Fixes and Improvements:

- Better reporting when links fail to resolve
- Failing link resolution during graph computation no longer fatal

## [0.18.2] - 2022-04-14

Fixes and Improvements:

- Fixed parsing error on empty direct links (#980 - thanks @chrisUsick)
- Improved rendering in preview of wikilinks that have link definitions (#979 - thanks @josephdecock)
- Restored handling of section-only wikilinks (#981)

## [0.18.1] - 2022-04-13

Fixes and Improvements:

- Fixed parsing error for direct links with square brackets in them (#977)
- Improved markdown direct link resolution (#972)
- Improved templates support for custom paths (#970)

## [0.18.0] - 2022-04-11

Features:

- Link synchronization on file rename

Internal:

- Changed graph computation on workspace change to simplify code

## [0.17.8] - 2022-04-01

Fixes and Improvements:

- Do not add ignored files to Foam upon change (#480)
- Restore full use of editor.action.openLink (#693)
- Minor performance improvements

## [0.17.7] - 2022-03-29

Fixes and Improvements:

- Include links with sections in backlinks (#895)
- Improved navigation when document editor is already open

## [0.17.6] - 2022-03-03

Fixes and Improvements:

- Don't fail on error when scannig workspace (#943 - thanks @develmusa)

## [0.17.5] - 2022-02-22

Fixes and Improvements:

- Added FOAM_SLUG template variable (#865 - Thanks @techCarpenter)

## [0.17.4] - 2022-02-13

Fixes and Improvements:

- Improvements to Foam variables in templates (#882 - thanks @movermeyer)
  - Foam variables can now be used just any other VS Code variables, including in combination with placeholders and transformers

## [0.17.3] - 2022-01-14

Fixes and Improvements:

- Fixed autocompletion with tags (#885 - thanks @memeplex)
- Improved "Open Daily Note" to be usabled in tasks (#897 - thanks @MCluck90)

## [0.17.2] - 2021-12-22

Fixes and Improvements:

- Improved support for wikilinks in titles (#878)
- Use syntax injection for wikilinks (#876 - thanks @memeplex)
- Fix when applying text edits in last line

Internal:

- DX: Clean up of testing setup (#881 - thanks @memeplex)

## [0.17.1] - 2021-12-16

Fixes and Improvements:

- Decorate markdown files only (#857)
- Fix template placeholders issue (#859)
- Improved replacement range for link completion

Internal:

- Major URI/path handling refactoring (#858 - thanks @memeplex)

## [0.17.0] - 2021-12-08

Features:

- Added first class support for sections (#856)
  - Sections can be referred to in wikilinks
  - Sections can be embedded
  - Autocompletion for sections
  - Diagnostic for sections
  - Embed sections

## [0.16.1] - 2021-11-30

Fixes and Improvements:

- Fixed diagnostic bug triggered when file had same suffix (#851)

## [0.16.0] - 2021-11-24

Features:

- Added support for unique wikilink identifiers (#841)
  - This change allows files that have the same name to be uniquely referenced as wikilinks
  - BREAKING CHANGE: wikilinks to attachments must now include the extension
- Added diagnostics for ambiguous wikilinks, with quick fixes available (#844)
- Added support for unique wikilinks in autocompletion (#845)

## [0.15.9] - 2021-11-23

Fixes and Improvements:

- Fixed filepath retrieval when creating note from template (#843)

## [0.15.8] - 2021-11-22

Fixes and Improvements:

- Re-enable link navigation for wikilinks (#840)

## [0.15.7] - 2021-11-21

Fixes and Improvements:

- Fixed template listing (#831)
- Fixed note creation from template (#834)

## [0.15.6] - 2021-11-18

Fixes and Improvements:

- Link Reference Generation is now OFF by default
- Fixed preview navigation (#830)

## [0.15.5] - 2021-11-15

Fixes and Improvements:

- Major improvement in navigation. Use link definitions and link references (#821)
- Fixed bug showing in hover reference the same more than once when it had multiple links to another (#822)

Internal:

- Foam URI refactoring (#820)
- Template service refactoring (#825)

## [0.15.4] - 2021-11-09

Fixes and Improvements:

- Detached Foam URI from VS Code URI. This should improve several path related issues in Windows. Given how core this change is, the release is just about this refactoring to easily detect possible side effects.

## [0.15.3] - 2021-11-08

Fixes and Improvements:

- Avoid delaying decorations on editor switch (#811 - thanks @memeplex)
- Fix preview issue when embedding a note and using reference definitions (#808 - thanks @pderaaij)

## [0.15.2] - 2021-10-27

Features:

- Added `FOAM_DATE_*` template variables (#781)

Fixes and Improvements:

- Dataviz: apply note type color to filter item label
- Dataviz: optimized rendering of graph to reduce load on CPU (#795)
- Preview: improved tag highlight in preview (#785 - thanks @pderaaij)
- Better handling of link reference definition (#786 - thanks @pderaaij)
- Link decorations are now enabled by default (can be turned off in settings)

## [0.15.1] - 2021-10-21

Fixes and Improvements:

- Improved filtering controls for graph (#782)
- Link Hover: Include other connected notes to link target

## [0.15.0] - 2021-10-04

Features:

- Preview on hover for wikilinks (#728 - thanks @JonasSprenger)
- Added tags and controls to graph dataviz (#737 - thanks @dannysemi)

Fixes and Improvements:

- Improved tags parsing (#708 - thanks @pderaaij)
- Fixed support for resources named like JS Object methods (#729 - thanks @JonasSprenger)

## [0.14.2] - 2021-07-24

Features:

- Autocompletion for tags (#708 - thanks @pderaaij)
- Use templates for new note created from wikilink (#712 - thanks @movermeyer)

Fixes and Improvements:

- Improved performance of initial file loading (#730 - thanks @pderaaij)

## [0.14.1] - 2021-07-14

Fixes and Improvements:

- Fixed NPE that would cause markdown preview to render incorrectly (#718 - thanks @pderaaij)

## [0.14.0] - 2021-07-13

Features:

- Create new note from selection (#666 - thanks @pderaaij)
- Use templates for daily notes (#700 - thanks @movermeyer)

Fixes and Improvements:

- Fixed for wikilink aliases in tables (#697 - thanks @pderaaij)
- Fixed link definition generation in presence of aliased wikilinks (#698 - thanks @pderaaij)
- Fixed template insertion of selected text (#701 - thanks @movermeyer)
- Fixed preview navigation (#710 - thanks @pderaaij)

## [0.13.8] - 2021-07-02

Fixes and Improvements:

- Improved handling of capitalization in wikilinks (#688 - thanks @pderaaij)
  - This update will make wikilinks with different capitalization, such as `[[wikilink]]` and `[[WikiLink]]` point to the same file. Please note that means that files that only differ in capitalization across the workspace would now be treated as having the same name
- Allow dots in wikilinks (#689 - thanks @pderaaij)
- Fixed a bug in the expansion of date snippets (thanks @syndenham-chorea)
- Added support for wikilink alias syntax, like `[[wikilink|label]]` (#689 - thanks @pderaaij)

## [0.13.7] - 2021-06-05

Fixes and Improvements:

- Fixed #667, incorrect resolution of foam-core library

Internal:

- BREAKING CHANGE: Removed Foam local plugins
  If you were previously using the alpha feature of Foam local plugins you will soon be able to migrate the functionality to the V1 API

## [0.13.6] - 2021-06-05

Fixes and Improvements:

- Fixed #667, incorrect resolution of foam-core library

## [0.13.5] - 2021-06-05

Fixes and Improvements:

- Improved support for nested tags (#661 - thanks @pderaaij)
- Allow YAML metadata in templates (#655 - thanks @movermeyer)
- Fixed template exclusion globs (#665)

## [0.13.4] - 2021-05-26

Fixes and Improvements:

- Added support for nested tags (#643 - thanks @pderaaij)
- Improved the flow of creating note from template (#645 - thanks @movermeyer)
- Fixed handling of title property in YAML (#647 - thanks @pderaaij and #546)

Internal:

- Updated various dependencies

## [0.13.3] - 2021-05-09

Fixes and Improvements:

- Improved Foam template variables resolution: unknown variables are now ignored (#622 - thanks @movermeyer)
- Fixed file matching in MarkdownProvider (#617)
- Fixed cancelling `Foam: Create New Note` and `Foam: Create New Note From Template` behavior (#623 - thanks @movermeyer)

## [0.13.2] - 2021-05-06

Fixes and Improvements:

- Fixed wikilink completion bug (#592 - thanks @RobinKing)
- Added support for stylable tags (#598 - thanks @Barabazs)
- Added "Create new note" command (#601 - thanks @movermeyer)
- Fixed navigation from placeholder and orphan panel (#600)

Internal:

- Refactored data model representation of resources: `Resource` (#593)

## [0.13.1] - 2021-04-21

Fixes and Improvements:

- fixed bug in Windows when running `Open Daily Note` command (#591 - Thanks @RobinKing)

## [0.13.0] - 2021-04-19

Features:

- Wikilink completion (#554)

Fixes and Improvements:

- fixed link navigation on path with spaces (#542)
- support for Chinese characters in tags (#567 - thanks @RobinKing)
- added support for `FOAM_TITLE` in templates (#549 - thanks @movermeyer)
- added configuration to enable/disable link navigation (#584)

## [0.12.1] - 2021-04-05

Fixes and Improvements:

- Link decorations are now optional (#558)
- Improved UX when creating notes from templates (#550 - thanks @movermeyer)

## [0.12.0] - 2021-03-22

Features:

- Launch daily note on startup (#501 - thanks @ingalles)
- Allow absolute directory in daily notes (#482 - thanks @movermeyer)
- Navigate wikilinks in Preview even without link definitions (#521)
- Workspace navigation (links and wikilinks) powered by Foam (#524)

Fixes and Improvements:

- Ignore directories that have .md extension (#533 - thanks @movermeyer)

## [0.11.0] - 2021-03-09

Features:

- Placeholders Panel: quickly see which placeholders and empty notes are in the workspace (#493 - thanks @joeltjames)
- Backlinks panel: now a Foam model powered backlinks panel (#514)

Fixes and Improvements:

- Dataviz: fixed graph node highlighting (#516, #517)

## [0.10.3] - 2021-03-01

Fixes and Improvements:

- Model: fixed wikilink resolution when using link definitions
- Templates: improved validation during template creation

## [0.10.2] - 2021-02-24

Fixes and Improvements:

- Templates: improved the flow of creating a new note from a template

## [0.10.1] - 2021-02-23

Fixes and Improvements:

- Model: fixed consolidation of model after change events
- Dataviz: improved consolidation of graph

## [0.10.0] - 2021-02-18

Features:

- Notes preview in panels (#468 - thanks @leonhfr)
- Added more style options to graph setting (lineColor, lineWidth, particleWidth (#479 - thanks @nitwit-se)

Internal:

- Refactored data model representation of notes graph: `FoamWorkspace` (#467)

## [0.9.1] - 2021-01-28

Fixes and Improvements:

- Panel: Updating orphan panel when adding and removing notes (#464 - thanks @leonhfr)

## [0.9.0] - 2021-01-27

Features:

- Panel: Added orphan panel (#457 - thanks @leonhfr)

## [0.8.0] - 2021-01-15

Features:

- Model: Now direct links are included in the Foam model (#433)
- Commaands: Added `Open random note` command (#440 - thanks @MCluck90)
- Dataviz: Added graph style override from VsCode theme (#438 - thanks @jmg-duarte)
- Dataviz: Added graph style customization based on note type (#449)

Fixes and Improvements:

- Various improvements and fixes in documentation (thanks @anglinb, @themaxdavitt, @elswork)

## [0.7.7] - 2020-12-31

Fixes and Improvements:

- Fixed word-based-suggestions (#415 #417 - thanks @bpugh!)
- Date snippets use standard wikilink syntax (#416 - thanks @MCluck90!)

## [0.7.6] - 2020-12-20

Fixes and Improvements:

- Fixed "Janitor" command issue in Windows (#410)

## [0.7.5] - 2020-12-17

Fixes and Improvements:

- Fixed "Open Daily Note" command issue in Windows (#407)

## [0.7.4] - 2020-12-16

Fixes and Improvements:

- Fixed a bug that was causing Foam to not work correctly in Windows (#391)

## [0.7.3] - 2020-12-13

Fixes and Improvements:

- Foam model: fix to link references on node update/deletion (#393 - thanks @AndrewNatoli)
- Dataviz: fix hover/selection (#401)
- Dataviz: improved logging
- Dataviz: style tweaks for better readability

## [0.7.2] - 2020-11-27

Fixes and Improvements:

- Dataviz: Sync note deletion
- Foam model: Fix to wikilink format (#386 - thanks @SanketDG)

## [0.7.1] - 2020-11-27

Features:

- Foam logging can now be inspected in VsCode Output panel (#377)

Fixes and Improvements:

- Foam model: Fixed bug in tags parsing (#382)
- Dataviz: Graph canvas now resizes with window (#383, #375)
- Dataviz: Limit label length for placeholder nodes (#381)

## [0.7.0] - 2020-11-25

Features:

- Foam stays in sync with changes in notes
- Dataviz: Added multiple selection in graph (shift+click on node)

Fixes and Improvements:

- Dataviz: Graph uses VSCode theme colors
- Reporting: Errors occurring during foam bootstrap are now reported for easier debugging

## [0.6.0] - 2020-11-19

Features:

- Added command to create notes from templates (#115 - Thanks @ingalless)

Fixes and Improvements:

- Foam model: Fixed bug that prevented wikilinks from being slugified (#323 - thanks @SanketDG)
- Editor: Improvements in defaults for ignored files setting (thanks @jmg-duarte)
- Dataviz: Centering of the graph on note displayed in active editor (#319)
- Dataviz: Improved graph styling
- Dataviz: Added setting to cap the length of labels in the graph (thanks @jmg-duarte)
- Misc: Fixed problem with packaging icon in extension (#350 - thanks @litanlitudan)

## [0.5.0] - 2020-11-09

Features:

- Added tags panel (#311)

Fixes and Improvements:

- Date snippets now support configurable completion actions (#307 - thanks @ingalless)
- Graph now show note titles when zooming in (#310)
- New `foam.files.ignore` setting to exclude globs from being processed by Foam (#304 - thanks @jmg-duarte)
- Errors in YAML parsing no longer causes foam to crash (#320)
- Fixed error in CLI command janitor & migrate (#312 - thanks @hikerpig)

## [0.4.0] - 2020-10-28

Features:

- Added `Foam: Show Graph` command
- Added date snippets (/+1d, ...) to create wikilinks to dates in daily note format
- Added `Foam: Copy to Clipboard without brackets` command

Improvements:

- Added new option to not generate wikilink definitions `foam.edit.linkReferenceDefinitions`: `off`

Bug Fixes:

- Daily note could be created before the daily note directory (#232)
- Fix issue with janitor crashing when file is only frontmatter (#222)
- Fix link references spacing when there is no trailing newline (#236)

New experimental features:

- Introduced foam local plugins

## [0.3.1] - 2020-07-26

Fixes and improvements:

- Fix [Daily Notes](https://docs.foam.md/features/daily-notes/) command on Windows.

## [0.3.0] - 2020-07-25

Features:

- [Daily Notes](https://docs.foam.md/features/daily-notes/)
- [Janitor](https://docs.foam.md/tools/workspace-janitor/) for updating headings and link references across your workspace

Fixes and improvements:

- [Configuration setting for generating link reference definitions with file extension](https://docs.foam.md/features/link-reference-definitions/#enabling-reference-definitions) to support standard markdown tools, such as GitHub web UI
- [Improvements to how new notes are indexed](https://github.com/foambubble/foam/pull/156)

## [0.2.0] - 2020-07-12

Improvements:

- Order link references alphabetically to cause smaller diffs
- Remove link references when links are removed
- Documentation improvements

Underneath, everything has changed:

- Published from [Foam monorepo](https://github.com/foambubble/foam)
- Rewrote markdown parsing to use unifiedjs AST
- Rewrote workspace index to user graphlib graph data structures

These changes will enable to make more robust and ambitious releases more frequently 🎉

## [0.1.7] - 2020-07-04

- Support paths to files in subdirectories

## [0.1.6] - 2020-07-02

- Add support for VS Code 1.45.1

## [0.1.5] - 2020-06-29

- Fix multiple issues related to excess/disappearing newlines ([#3](https://github.com/foambubble/foam-vscode/issues/3), [#5](https://github.com/foambubble/foam-vscode/issues/5), [#10](https://github.com/foambubble/foam-vscode/issues/10))

## [0.1.4] - 2020-06-25

- Fix flaky reference block replacement logic that would occasionally leave
  trailing fragments in the end of the document ([#3](https://github.com/foambubble/foam-vscode/issues/3))

## 0.1.3 - 2020-06-25

- Include Getting Started instructions

## [0.1.2] - 2020-06-24

- Update extension name.

## [0.1.1] - 2020-06-24

- Fix markdown link format (`link.md` to just `link`).

## [0.1.0] - 2020-06-24

- Initial release

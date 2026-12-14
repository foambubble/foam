# Link Reference Definitions

Link reference definitions make your notes compatible with standard Markdown processors by converting wikilinks to standard Markdown references.

Foam doesn't need references in order to work, but this feature is aimed at supporting other tools you might want to integrate with.

## What Are Link Reference Definitions?

Foam can automatically add reference definitions to the bottom of your notes:

**Your note:**

```markdown
# Machine Learning

Related to [[Data Science]] and [[Statistics]].
```

**With reference definitions:**

```markdown
# Machine Learning

Related to [[Data Science]] and [[Statistics]].

[Data Science]: data-science.md 'Data Science'
[Statistics]: statistics.md 'Statistics'
```

## Enabling Reference Definitions

Configure in your settings:

```json
{
  "foam.edit.linkReferenceDefinitions": "withExtensions"
}
```

**Options:**

- `"off"` - Foam doesn't manage definitions (default)
- `"withoutExtensions"` - References without extension
- `"withExtensions"` - References with extension
- `"none"` - Remove the definitions for your wikilinks

If you are using your notes only within Foam, you can keep definitions `off` (also to reduce clutter), otherwise pick your setting based on what is required by your use case.

Your setting applies to definitions that are already in your notes, not only to new ones: a `[Statistics]: statistics 'Statistics'` under `withExtensions` is rewritten to `statistics.md`, and under `none` it is removed. The title is left as you wrote it. To bring a whole workspace in line in one go, run `foam lint --fix` (see [[workspace-lint]]) or save each note.

Definitions you wrote yourself are left alone: external links, definitions used by a Markdown reference link (`[text][label]`) and footnotes.

## How It Works

1. Scans your note for wikilinks
2. Generates reference definitions when you save
3. Updates definitions when links change
4. Maintains the auto-generated section

## Benefits

- **Standard Markdown compatibility** - Works with any Markdown processor
- **Publishing platforms** - Compatible with GitHub Pages, Jekyll, etc.
- **Future-proofing** - Not locked into Foam-specific format
- **Team collaboration** - Others can read notes without Foam

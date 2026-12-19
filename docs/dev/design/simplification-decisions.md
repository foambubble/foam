# Simplification decisions

From a November 2026 review of what Foam could drop. These are settled: a later pass leaves them alone unless the maintainer reopens them.

Kept:

- the Orphans and Placeholders views, rather than folding them into Smart Folders
- the Notes explorer's text filter
- link reference definitions
- AI embeddings

Removed: the `foam.files.ignore` setting, and the `create-note-from-default-template`, `update-graph`, `clear-cache` and `copy-without-brackets` commands.

Still open:

- `foam.graph.style` has no deprecation message.
- The query `expression` field.
- The legacy daily-note settings handling in `packages/foam-core/src/templates/daily-note-location.ts`.
- `docs/user/getting-started/first-workspace.md` still calls multi-root workspaces deprecated.
- The completion settings plumbing.

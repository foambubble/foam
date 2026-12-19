# Performance findings

What earlier performance work established, so the next attempt starts from it.

- **Foam's markdown-it plugins run in VS Code's shared Markdown engine.** `extendMarkdownIt` feeds hover tooltips and other rendering, not only an open preview, so a slow plugin freezes the editor with no preview open. In July 2026 a table rule that re-scanned the whole document for each line froze a list-heavy note for 5 seconds; `escape-wikilink-pipes.ts` now encodes once before the block pass and decodes once after it.
- **Each edit costs one full parse of the edited note.** The text is new, so the parser cache misses once; the other providers then hit the cache, which is keyed on the URI and a hash of the text.
- **`worker_threads` failed to start in VS Code's desktop extension host** (`spawn EBADF`) in July 2026, while plain Node ran the same bundle. Spawning the worker during activation broke Foam's startup, so the off-thread parser was removed. A retry should spawn lazily and give up for good on the first failure.
- **The graph updates incrementally.** A full rebuild took about 200 ms per edit at 10,000 notes; `graph-incremental.test.ts` checks that the incremental graph equals a rebuild after each kind of change.

---
'@foam/core': patch
'@foam/cli': patch
'foam-vscode': patch
---

The template offered in place of the deprecated daily-note settings now keeps quoted text from `filenameFormat` and `titleFormat`, and reads `MM` as minutes and `TT`/`tt` as AM/PM, as those settings did. Before, `'Journal' yyyy-mm-dd` gave `'Journaml' 2026-01-04` and `HH:MM` showed the month in place of the minutes.

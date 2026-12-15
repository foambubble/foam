---
'@foam/core': patch
'@foam/cli': patch
'foam-vscode': patch
---

`FOAM_DATE_SECONDS_UNIX` resolves to whole seconds, as VS Code's `CURRENT_SECONDS_UNIX` does, instead of a value with milliseconds such as `1634239923.456`.

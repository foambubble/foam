# Orphaned Notes

Foam helps you to find orphans: notes that have neither forward links nor backlinks.

Orphans can be found in the Orphans panel.

Use the `foam.orphans.exclude` setting to leave directories out of the panel. It takes a list of glob patterns; for example, a value of `["journal/**/*"]` would exclude your daily notes.

The panel groups orphans by folder by default. Use the button in the panel's title bar to switch between grouping by folder and a flat list; Foam remembers your choice.

To list orphans from the terminal, see [[list|foam list orphans]].

[list|foam list orphans]: cli/list.md 'foam list'

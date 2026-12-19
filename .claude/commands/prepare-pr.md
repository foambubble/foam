# Prepare PR Command

Analyze the current branch changes and generate:

- a PR title
- a PR description
- considerations for the developer before pushing the PR

Output the title and description ready to paste into GitHub.

## PR TITLE

Use format: `type(scope): description`

- type: feat/fix/refactor/perf/docs/chore
- Keep under 72 characters
- Be specific but brief

## PR DESCRIPTION

It should have these sections (use a paragraph per section, no need to title them).
CONSTRAINTS:

- 100-200 words total
- No file names or "updated X file" statements
- Active voice
- No filler or pleasantries
- Focus on WHAT and WHY, not HOW

### What Changed

List 2-4 changes grouped by DOMAIN, not files. Focus on:

- User-facing changes
- Architectural shifts
- API changes
  Skip trivial updates (formatting, minor refactors).

### Why

One sentence explaining motivation (skip if obvious from title).

### Shown

The changed behavior, as AGENTS.md's "Show, don't explain" lists it for each kind of change: command output or log lines before and after, caller code before and after, in code blocks. For a screenshot or a GIF, put a line naming the file for the contributor to drag in. Not counted in the word limit. Omit only when nothing changes that anyone sees, such as a test-only change.

### Critical Notes

ONLY include if relevant:

- Breaking changes
- Performance impact
- Security implications
- New dependencies
- Required config/env changes
- Database migrations

If no critical notes exist, omit this section.

## Considerations

Run the `yarn lint` command and report any failures.
Also analyze the changeset, and act as a PR reviewer to provide comments about the changes.

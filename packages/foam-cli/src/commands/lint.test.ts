import fs from 'node:fs';
import path from 'node:path';
import {
  buildRules,
  formatLintText,
  runLintCommand,
  type LintResult,
} from './lint';
import { withTmpWorkspace, TestLogger } from '../test/test-utils';
import { setColorsEnabled } from '../support/colors';

setColorsEnabled(false);

// ─── buildRules ───────────────────────────────────────────────────────────────

describe('buildRules', () => {
  it('returns both rules when no filter given', () => {
    const rules = buildRules([], 'withoutExtensions');
    expect(rules.map(r => r.id)).toEqual([
      'missing-heading',
      'stale-definitions',
    ]);
  });

  it('returns only missing-heading when filtered', () => {
    const rules = buildRules(['missing-heading'], 'withoutExtensions');
    expect(rules.map(r => r.id)).toEqual(['missing-heading']);
  });

  it('omits stale-definitions when link reference definitions are off (#1722)', () => {
    const rules = buildRules([], 'off');
    expect(rules.map(r => r.id)).toEqual(['missing-heading']);
  });

  it('omits stale-definitions when asked for explicitly but off (#1722)', () => {
    const rules = buildRules(['stale-definitions'], 'off');
    expect(rules).toEqual([]);
  });

  it('returns only stale-definitions when filtered', () => {
    const rules = buildRules(['stale-definitions'], 'withoutExtensions');
    expect(rules.map(r => r.id)).toEqual(['stale-definitions']);
  });

  it('keeps stale-definitions when definitions are set to none (#1819)', () => {
    const rules = buildRules([], 'none');
    expect(rules.map(r => r.id)).toEqual([
      'missing-heading',
      'stale-definitions',
    ]);
  });
});

// ─── formatLintText ───────────────────────────────────────────────────────────

describe('formatLintText', () => {
  it('returns empty string with no results', () => {
    expect(formatLintText([])).toBe('');
  });

  it('formats ESLint-style output', () => {
    const results: LintResult[] = [
      {
        uri: '/workspace/notes/project.md',
        path: 'notes/project.md',
        issues: [
          {
            code: 'missing-heading',
            message: 'Note is missing an h1 heading',
            line: 1,
            column: 1,
            fixable: true,
          },
        ],
      },
    ];
    const out = formatLintText(results);
    expect(out).toContain('notes/project.md');
    expect(out).toContain('1:1');
    expect(out).toContain('missing-heading');
    expect(out).toContain('fixable');
    expect(out).toContain('1 problem');
  });

  it('includes summary with counts', () => {
    const results: LintResult[] = [
      {
        uri: '/w/a.md',
        path: 'a.md',
        issues: [
          {
            code: 'missing-heading',
            message: 'msg',
            line: 1,
            column: 1,
            fixable: true,
          },
          {
            code: 'stale-definitions',
            message: 'msg',
            line: 5,
            column: 1,
            fixable: true,
          },
        ],
      },
    ];
    const out = formatLintText(results);
    expect(out).toContain('2 problems');
    expect(out).toContain('2 fixable');
  });
});

// ─── runLintCommand ───────────────────────────────────────────────────────────

describe('runLintCommand', () => {
  it('prints help with --help', async () => {
    const logger = new TestLogger();
    const code = await runLintCommand(['--help'], logger);
    expect(code).toBe(0);
    expect(logger.logs[0]).toContain('foam lint');
  });

  it('returns exit 0 when workspace has no issues', () =>
    withTmpWorkspace(
      { 'clean.md': '# Clean Note\n\nNo issues here.\n' },
      async ({ rootDir }) => {
        const logger = new TestLogger();
        const code = await runLintCommand(['--workspace', rootDir], logger);
        expect(code).toBe(0);
        expect(logger.errors).toHaveLength(0);
      }
    ));

  it('returns exit 2 when issues are found', () =>
    withTmpWorkspace(
      { 'no-heading.md': 'No heading here.\n' },
      async ({ rootDir }) => {
        const logger = new TestLogger();
        const code = await runLintCommand(['--workspace', rootDir], logger);
        expect(code).toBe(2);
      }
    ));

  it('reports missing-heading issue in text format', () =>
    withTmpWorkspace(
      { 'no-heading.md': 'Content without a heading.\n' },
      async ({ rootDir }) => {
        const logger = new TestLogger();
        await runLintCommand(['--workspace', rootDir], logger);
        const out = logger.logs.join('\n');
        expect(out).toContain('no-heading.md');
        expect(out).toContain('missing-heading');
      }
    ));

  it('returns JSON array with --format json', () =>
    withTmpWorkspace(
      { 'no-heading.md': 'Content without a heading.\n' },
      async ({ rootDir }) => {
        const logger = new TestLogger();
        const code = await runLintCommand(
          ['--format', 'json', '--workspace', rootDir],
          logger
        );
        expect(code).toBe(2);
        const result = JSON.parse(logger.logs[0]);
        expect(Array.isArray(result)).toBe(true);
        expect(result[0]).toHaveProperty('path');
        expect(result[0]).toHaveProperty('issues');
        expect(result[0].issues[0]).toHaveProperty('code', 'missing-heading');
        expect(result[0].issues[0]).toHaveProperty('line');
        expect(result[0].issues[0]).toHaveProperty('fixable', true);
      }
    ));

  it('returns empty JSON array when no issues', () =>
    withTmpWorkspace(
      { 'clean.md': '# Clean\n\nFine.\n' },
      async ({ rootDir }) => {
        const logger = new TestLogger();
        const code = await runLintCommand(
          ['--format', 'json', '--workspace', rootDir],
          logger
        );
        expect(code).toBe(0);
        const result = JSON.parse(logger.logs[0]);
        expect(result).toEqual([]);
      }
    ));

  it('--rule filters to only the given rule', () =>
    withTmpWorkspace(
      { 'no-heading.md': 'Content without a heading.\n' },
      async ({ rootDir }) => {
        const logger = new TestLogger();
        const code = await runLintCommand(
          ['--rule', 'missing-heading', '--workspace', rootDir],
          logger
        );
        expect(code).toBe(2);
        const out = logger.logs.join('\n');
        expect(out).toContain('missing-heading');
        expect(out).not.toContain('stale-definitions');
      }
    ));

  it('returns error for unknown --rule', async () => {
    const logger = new TestLogger();
    const code = await runLintCommand(['--rule', 'nonexistent-rule'], logger);
    expect(code).toBe(1);
    expect(logger.errors[0]).toContain('nonexistent-rule');
  });

  it('--fix applies fixable issues and returns exit 0', () =>
    withTmpWorkspace(
      { 'no-heading.md': 'Content without a heading.\n' },
      async ({ rootDir }) => {
        const logger = new TestLogger();
        const code = await runLintCommand(
          ['--fix', '--workspace', rootDir],
          logger
        );
        expect(code).toBe(0);
        expect(
          fs.readFileSync(path.join(rootDir, 'no-heading.md'), 'utf8')
        ).toContain('# No Heading');
      }
    ));

  it('--fix refuses to change a note that is a symlink to a file outside the workspace', () =>
    withTmpWorkspace({}, async ({ rootDir }) => {
      // Named after the temp workspace, so a run that does escape can't leave
      // a folder that a later run would trip over.
      const outside = path.join(
        rootDir,
        '..',
        `${path.basename(rootDir)}-escaped`
      );
      fs.mkdirSync(outside);
      try {
        fs.writeFileSync(
          path.join(outside, 'target.md'),
          'Content without a heading.\n'
        );
        fs.symlinkSync(
          path.join(outside, 'target.md'),
          path.join(rootDir, 'no-heading.md')
        );

        const logger = new TestLogger();
        const code = await runLintCommand(
          ['--fix', '--workspace', rootDir],
          logger
        );

        expect(code).toBe(1);
        expect(logger.errors.join('\n')).toContain('outside the workspace');
        expect(fs.readFileSync(path.join(outside, 'target.md'), 'utf8')).toBe(
          'Content without a heading.\n'
        );
      } finally {
        fs.rmSync(outside, { recursive: true, force: true });
      }
    }));

  it('--fix with no fixable issues reports nothing to fix', () =>
    withTmpWorkspace(
      { 'clean.md': '# Clean\n\nFine.\n' },
      async ({ rootDir }) => {
        const logger = new TestLogger();
        const code = await runLintCommand(
          ['--fix', '--workspace', rootDir],
          logger
        );
        expect(code).toBe(0);
        expect(logger.logs.join('')).toContain('No fixable');
      }
    ));

  it('does not report or fix stale-definitions when foam.edit.linkReferenceDefinitions is off (#1722)', () =>
    withTmpWorkspace(
      {
        '.vscode/settings.json': JSON.stringify({
          'foam.edit.linkReferenceDefinitions': 'off',
        }),
        'a.md': '# A\n\nSee [[b]].\n',
        'b.md': '# B\n',
      },
      async ({ rootDir }) => {
        const logger = new TestLogger();
        const code = await runLintCommand(['--workspace', rootDir], logger);
        expect(code).toBe(0);
        expect(logger.logs.join('\n')).not.toContain('stale-definitions');

        await runLintCommand(
          ['--fix', '--workspace', rootDir],
          new TestLogger()
        );
        expect(fs.readFileSync(path.join(rootDir, 'a.md'), 'utf8')).toBe(
          '# A\n\nSee [[b]].\n'
        );
      }
    ));

  it('errors when --rule stale-definitions is requested but foam.edit.linkReferenceDefinitions is off (#1722)', () =>
    withTmpWorkspace(
      {
        '.vscode/settings.json': JSON.stringify({
          'foam.edit.linkReferenceDefinitions': 'off',
        }),
        'a.md': '# A\n\nSee [[b]].\n',
        'b.md': '# B\n',
      },
      async ({ rootDir }) => {
        const logger = new TestLogger();
        const code = await runLintCommand(
          ['--rule', 'stale-definitions', '--fix', '--workspace', rootDir],
          logger
        );
        expect(code).toBe(1);
        expect(logger.errors[0]).toContain(
          'foam.edit.linkReferenceDefinitions'
        );
        expect(fs.readFileSync(path.join(rootDir, 'a.md'), 'utf8')).toBe(
          '# A\n\nSee [[b]].\n'
        );
      }
    ));

  it('errors without running the other rules when --rule names stale-definitions alongside a runnable rule but it is off (#1722)', () =>
    withTmpWorkspace(
      {
        '.vscode/settings.json': JSON.stringify({
          'foam.edit.linkReferenceDefinitions': 'off',
        }),
        'no-heading.md': 'Content without a heading.\n',
      },
      async ({ rootDir }) => {
        const logger = new TestLogger();
        const code = await runLintCommand(
          [
            '--rule',
            'missing-heading',
            '--rule',
            'stale-definitions',
            '--workspace',
            rootDir,
          ],
          logger
        );
        expect(code).toBe(1);
        expect(logger.errors[0]).toContain(
          'foam.edit.linkReferenceDefinitions'
        );
        expect(logger.logs.join('\n')).not.toContain('missing-heading');
      }
    ));

  it('reports and fixes a definition that does not match the extension setting (#1819)', () =>
    withTmpWorkspace(
      {
        '.vscode/settings.json': JSON.stringify({
          'foam.edit.linkReferenceDefinitions': 'withExtensions',
        }),
        'a.md': '# A\n\nSee [[b]].\n\n[b]: b "B"\n',
        'b.md': '# B\n',
      },
      async ({ rootDir }) => {
        const logger = new TestLogger();
        const code = await runLintCommand(
          ['--rule', 'stale-definitions', '--workspace', rootDir],
          logger
        );
        expect(code).toBe(2);
        expect(logger.logs.join('\n')).toContain('stale-definitions');

        await runLintCommand(
          ['--rule', 'stale-definitions', '--fix', '--workspace', rootDir],
          new TestLogger()
        );
        expect(fs.readFileSync(path.join(rootDir, 'a.md'), 'utf8')).toContain(
          '[b]: b.md "B"'
        );
      }
    ));

  it('removes the definitions Foam owns when foam.edit.linkReferenceDefinitions is none (#1819)', () =>
    withTmpWorkspace(
      {
        '.vscode/settings.json': JSON.stringify({
          'foam.edit.linkReferenceDefinitions': 'none',
        }),
        'a.md': '# A\n\nSee [[b]].\n\n[b]: b.md "B"\n',
        'b.md': '# B\n',
      },
      async ({ rootDir }) => {
        const code = await runLintCommand(
          ['--rule', 'stale-definitions', '--fix', '--workspace', rootDir],
          new TestLogger()
        );
        expect(code).toBe(0);
        expect(
          fs.readFileSync(path.join(rootDir, 'a.md'), 'utf8')
        ).not.toContain('[b]:');
      }
    ));

  it('uses the configured foam.edit.linkReferenceDefinitions value when fixing (#1722)', () =>
    withTmpWorkspace(
      {
        '.vscode/settings.json': JSON.stringify({
          'foam.edit.linkReferenceDefinitions': 'withExtensions',
        }),
        'a.md': '# A\n\nSee [[b]].\n',
        'b.md': '# B\n',
      },
      async ({ rootDir }) => {
        const code = await runLintCommand(
          ['--fix', '--workspace', rootDir],
          new TestLogger()
        );
        expect(code).toBe(0);
        expect(fs.readFileSync(path.join(rootDir, 'a.md'), 'utf8')).toContain(
          '[b]: b.md "B"'
        );
      }
    ));

  it('--fix with --format json returns fixed count', () =>
    withTmpWorkspace(
      { 'no-heading.md': 'Content without a heading.\n' },
      async ({ rootDir }) => {
        const logger = new TestLogger();
        const code = await runLintCommand(
          ['--fix', '--format', 'json', '--workspace', rootDir],
          logger
        );
        expect(code).toBe(0);
        const result = JSON.parse(logger.logs[0]);
        expect(result).toHaveProperty('fixed');
        expect(result.fixed).toBeGreaterThan(0);
      }
    ));
});

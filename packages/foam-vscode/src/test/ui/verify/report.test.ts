import { mkdtempSync, readdirSync, rmSync } from 'fs';
import os from 'os';
import path from 'path';
import { createRunDir, renderReport, type RunInfo } from './report';

const RUN: RunInfo = {
  source: '.claude/skills/verify-foam/fixture',
  commit: '2554530d, with uncommitted changes',
  bundleBuiltAt: '2026-12-19 15:02',
  openedAt: '2026-12-19 15:04',
};

describe('renderReport', () => {
  it('names what was verified: the folder, the checkout and the build', () => {
    const report = renderReport(RUN, []);

    expect(report).toContain('.claude/skills/verify-foam/fixture');
    expect(report).toContain('2554530d, with uncommitted changes');
    expect(report).toContain('2026-12-19 15:02');
    expect(report).toContain('2026-12-19 15:04');
  });

  it('lists the steps in order, each with the command line that ran it', () => {
    const report = renderReport(RUN, [
      { args: ['open', RUN.source], captures: [] },
      { args: ['open-file', 'jobs.md'], captures: [] },
      { args: ['type', 'Also [['], captures: [] },
    ]);

    const open = report.indexOf(
      'yarn verify-foam open .claude/skills/verify-foam/fixture'
    );
    const openFile = report.indexOf('yarn verify-foam open-file jobs.md');
    const type = report.indexOf("yarn verify-foam type 'Also [['");
    expect(open).toBeGreaterThan(-1);
    expect(openFile).toBeGreaterThan(open);
    expect(type).toBeGreaterThan(openFile);
  });

  it('quotes arguments so the command line can be pasted into a shell', () => {
    const report = renderReport(RUN, [
      { args: ['command', 'Foam: Show Graph'], captures: [] },
      { args: ['type', "it's"], captures: [] },
      { args: ['type', ''], captures: [] },
      { args: ['type', '$HOME *'], captures: [] },
    ]);

    expect(report).toContain("yarn verify-foam command 'Foam: Show Graph'");
    expect(report).toContain("yarn verify-foam type 'it'\\''s'");
    expect(report).toContain("yarn verify-foam type ''");
    expect(report).toContain("yarn verify-foam type '$HOME *'");
  });

  it('shows a screenshot as an image', () => {
    const report = renderReport(RUN, [
      {
        args: ['screenshot', 'graph'],
        captures: [{ file: '02-graph.png' }],
      },
    ]);

    expect(report).toContain('![02-graph](02-graph.png)');
  });

  it('shows a snapshot, editor lines and command output as text', () => {
    const report = renderReport(RUN, [
      {
        args: ['snapshot', 'suggest', '--role', 'listbox'],
        captures: [
          {
            file: '03-suggest.aria.yml',
            text: '- listbox "Suggest":\n  - option "mulching"',
          },
        ],
      },
      {
        args: ['lines', 'jobs'],
        captures: [{ file: '04-jobs.txt', text: 'Also [[mulching]]' }],
      },
    ]);

    expect(report).toContain(
      '```yaml\n- listbox "Suggest":\n  - option "mulching"\n```'
    );
    expect(report).toContain('```text\nAlso [[mulching]]\n```');
  });

  it("shows a foam command's output and exit code", () => {
    const report = renderReport(RUN, [
      {
        args: ['foam', 'lint'],
        captures: [
          { file: '05-stdout.txt', text: 'jobs.md: missing heading' },
          { file: '05-stderr.txt', text: 'Warning: slow disk' },
        ],
        exitCode: 2,
      },
    ]);

    expect(report).toContain('jobs.md: missing heading');
    expect(report).toContain('Warning: slow disk');
    expect(report).toContain('Exit code: 2');
  });

  it('keeps text intact when it contains a code fence', () => {
    const text = 'Notes:\n```js\nconsole.log(1)\n```';
    const report = renderReport(RUN, [
      {
        args: ['foam', 'note', 'show', 'jobs', '--content'],
        captures: [{ file: '06-stdout.txt', text }],
        exitCode: 0,
      },
    ]);

    expect(report).toContain('````text\n' + text + '\n````');
  });

  it('marks a failed step with its message and screenshot', () => {
    const report = renderReport(RUN, [
      {
        args: ['click', '--role', 'button', '--name', 'Nope'],
        captures: [{ file: '07-failure.png' }],
        error: 'No button named "Nope"',
      },
    ]);

    expect(report).toMatch(/failed/i);
    expect(report).toContain('No button named "Nope"');
    expect(report).toContain('![07-failure](07-failure.png)');
  });
});

describe('createRunDir', () => {
  it('never reuses the folder of an earlier run', () => {
    const base = mkdtempSync(path.join(os.tmpdir(), 'foam-verify-test-'));
    try {
      const first = createRunDir(base, '2026-12-19T15-04-05-fixture');
      const second = createRunDir(base, '2026-12-19T15-04-05-fixture');

      expect(second).not.toBe(first);
      expect(readdirSync(base).sort()).toEqual([
        '2026-12-19T15-04-05-fixture',
        '2026-12-19T15-04-05-fixture-2',
      ]);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });
});

import { spawnSync } from 'child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'fs';
import os from 'os';
import path from 'path';
import { expect, onTestFinished, test } from 'vitest';
import { isRunning, REPO_ROOT, type Session } from './session';

test('the verify command opens a folder, captures the window, and keeps the evidence when it closes', () => {
  const scratch = mkdtempSync(path.join(os.tmpdir(), 'foam-verify-ui-'));
  const notes = path.join(scratch, 'notes');
  const out = path.join(scratch, 'out');
  mkdirSync(notes);
  writeFileSync(path.join(notes, 'alpha.md'), '# Alpha\n\nSee [[beta]].\n');
  writeFileSync(path.join(notes, 'beta.md'), '# Beta\n');
  const verify = (...args: string[]) =>
    spawnSync('yarn', ['-s', 'verify-foam', ...args], {
      cwd: REPO_ROOT,
      env: { ...process.env, FOAM_VERIFY_OUT: out },
      encoding: 'utf8',
    });
  onTestFinished(() => {
    verify('close');
    rmSync(scratch, { recursive: true, force: true });
  });

  expect(verify('open', notes)).toMatchObject({ status: 0 });
  const session = JSON.parse(
    readFileSync(path.join(out, 'session.json'), 'utf8')
  ) as Session;
  expect(verify('command', 'Foam: Show Graph')).toMatchObject({ status: 0 });
  expect(verify('screenshot', 'graph')).toMatchObject({ status: 0 });
  expect(verify('close')).toMatchObject({ status: 0 });

  expect(readdirSync(session.evidenceDir)).toContain('03-graph.png');
  const report = readFileSync(
    path.join(session.evidenceDir, 'report.md'),
    'utf8'
  );
  expect(report).toContain("yarn verify-foam command 'Foam: Show Graph'");
  expect(report).toContain('![03-graph](03-graph.png)');
  expect(existsSync(session.sandbox.workspace)).toBe(false);
  expect(isRunning(session.pid)).toBe(false);
  expect(verify('status').stdout).toContain('No window is open.');
});

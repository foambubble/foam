import { spawn } from 'child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'fs';
import path from 'path';
import { chromium, type Browser } from 'playwright-core';
import { downloadTestVSCode } from '../../support/vscode-version';
import {
  launchArgs,
  launchEnv,
  VSCodeWindow,
  type VSCodeSandbox,
} from '../vscode-window';
import type { RunInfo } from './report';

export const PACKAGE_ROOT = path.resolve(__dirname, '../../../..');
export const REPO_ROOT = path.resolve(PACKAGE_ROOT, '../..');

/** Where this checkout keeps its session file and every run's evidence. */
export const OUT_DIR =
  process.env.FOAM_VERIFY_OUT ?? path.join(PACKAGE_ROOT, 'out', 'verify');

const SESSION_FILE = path.join(OUT_DIR, 'session.json');

/** The window this checkout has open, as `open` left it. */
export interface Session {
  pid: number;
  sandbox: VSCodeSandbox;
  evidenceDir: string;
  run: RunInfo;
}

/** A connection to the session's window, to drop when the action is done. */
export interface Connection {
  window: VSCodeWindow;
  browser: Browser;
}

export function readSession(): Session | undefined {
  return existsSync(SESSION_FILE)
    ? (JSON.parse(readFileSync(SESSION_FILE, 'utf8')) as Session)
    : undefined;
}

/**
 * Starts VS Code on `sandbox` with this checkout's extension, detached so it
 * outlives this process, and records the session.
 */
export async function launch(
  sandbox: VSCodeSandbox,
  evidenceDir: string,
  run: RunInfo
): Promise<Session> {
  const executable = await downloadTestVSCode(PACKAGE_ROOT);
  const child = spawn(
    executable,
    [...launchArgs(sandbox, PACKAGE_ROOT), '--remote-debugging-port=0'],
    { env: launchEnv(), detached: true, stdio: 'ignore' }
  );
  child.unref();
  if (child.pid === undefined) {
    throw new Error(`Could not start ${executable}`);
  }
  const session = { pid: child.pid, sandbox, evidenceDir, run };
  writeFileSync(SESSION_FILE, JSON.stringify(session, null, 2));
  return session;
}

/** Connects to the session's window; waits up to `timeout` for it to be up. */
export async function connect(
  session: Session,
  { timeout = 60_000 } = {}
): Promise<Connection> {
  const deadline = Date.now() + timeout;
  // VS Code writes the debugging port it picked here once it listens
  const portFile = path.join(session.sandbox.userDataDir, 'DevToolsActivePort');
  while (!existsSync(portFile)) {
    if (!isRunning(session.pid)) throw new Error('VS Code exited');
    if (Date.now() > deadline) throw new Error('VS Code did not start');
    await sleep(100);
  }
  const port = readFileSync(portFile, 'utf8').split('\n')[0];
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, {
    timeout,
  });
  for (;;) {
    const page = browser
      .contexts()
      .flatMap(context => context.pages())
      .find(page => page.url().endsWith('workbench.html'));
    if (page) {
      page.setDefaultTimeout(10_000);
      const window = await VSCodeWindow.attach(
        page,
        session.evidenceDir,
        session.sandbox
      );
      return { window, browser };
    }
    if (Date.now() > deadline) {
      await browser.close();
      throw new Error('VS Code opened no workbench window');
    }
    await sleep(100);
  }
}

/**
 * Closes the session's window, killing what is left of it after 10 s, and
 * removes its workspace copy, its profile and the session file. The evidence
 * stays.
 */
export async function close(session: Session) {
  if (isRunning(session.pid)) {
    await connect(session, { timeout: 5_000 })
      .then(({ browser }) => browser.newBrowserCDPSession())
      .then(cdp => cdp.send('Browser.close'))
      .catch(() => undefined);
    const deadline = Date.now() + 10_000;
    while (isRunning(session.pid) && Date.now() < deadline) await sleep(100);
  }
  // VS Code's helpers share the group of the process `launch` spawned
  signal(-session.pid, 'SIGKILL');
  rmSync(session.sandbox.dir, { recursive: true, force: true, maxRetries: 3 });
  rmSync(SESSION_FILE, { force: true });
}

export function isRunning(pid: number): boolean {
  return signal(pid, 0);
}

/** Sends `name` to `pid`; false when there is no such process. */
function signal(pid: number, name: NodeJS.Signals | 0): boolean {
  try {
    process.kill(pid, name);
    return true;
  } catch {
    return false;
  }
}

function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import os from 'os';
import path from 'path';
import {
  _electron as electron,
  type ElectronApplication,
} from 'playwright-core';
import { expect, inject, onTestFinished } from 'vitest';
import {
  createSandbox,
  launchArgs,
  launchEnv,
  slug,
  VSCodeWindow,
} from './vscode-window';

const WINDOW_SIZE = { width: 1280, height: 800 };

const clearedScreenshotDirs = new Set<string>();

export interface OpenVSCodeOptions {
  /** The workspace's files, by path relative to its root. */
  files: Record<string, string>;
  /** User settings, over the harness's own. */
  settings?: Record<string, unknown>;
}

/**
 * Opens a VS Code window on a new workspace holding `files`, with this
 * checkout's extension and a fresh profile, and waits for Foam to activate.
 * The window is closed and its files removed when the test finishes; if the
 * test failed, a screenshot of the window is kept first.
 */
export async function openVSCode(
  options: OpenVSCodeOptions
): Promise<VSCodeWindow> {
  // A short base path: VS Code's IPC socket lives in the user-data dir on
  // macOS, and a socket path over 104 characters fails with ENOTSOCK.
  const sandbox = createSandbox(
    mkdtempSync(path.join(os.tmpdir(), 'foam-ui-')),
    options.settings
  );
  const screenshotDir = currentTestScreenshotDir();
  // a test's screenshots replace those of its last run, and no other test's
  if (!clearedScreenshotDirs.has(screenshotDir)) {
    rmSync(screenshotDir, { recursive: true, force: true });
    clearedScreenshotDirs.add(screenshotDir);
  }

  for (const [file, content] of Object.entries(options.files)) {
    const target = path.join(sandbox.workspace, file);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, content);
  }

  let window: VSCodeWindow | undefined;
  let app: ElectronApplication | undefined;
  onTestFinished(async ({ task }) => {
    if (task.result?.state === 'fail' && window) {
      await window.screenshot('failure').catch(() => undefined);
    }
    await app?.close();
    rmSync(sandbox.dir, { recursive: true, force: true, maxRetries: 3 });
  });

  app = await electron.launch({
    executablePath: inject('vscodeExecutable'),
    args: launchArgs(sandbox, inject('extensionDevelopmentPath')),
    env: launchEnv(),
  });
  const page = await app.firstWindow();
  await app.evaluate(({ BrowserWindow }, size) => {
    BrowserWindow.getAllWindows()[0].setContentSize(size.width, size.height);
  }, WINDOW_SIZE);

  window = await VSCodeWindow.attach(page, screenshotDir, sandbox);
  await window.waitForFoamContributions();
  await window.activateFoam();
  return window;
}

/** `<results>/<test file>/<test name>`, for the test running now. */
function currentTestScreenshotDir() {
  const { testPath, currentTestName } = expect.getState();
  return path.join(
    inject('uiTestResultsDir'),
    path.basename(testPath ?? 'unknown', '.ui.ts'),
    slug(currentTestName ?? 'unknown')
  );
}

import { mkdirSync, mkdtempSync, writeFileSync } from 'fs';
import os from 'os';
import path from 'path';
import type { Frame, Locator, Page } from 'playwright-core';

/**
 * Settings that keep the window the same from run to run: nothing opens or
 * announces itself unless the test asks for it.
 */
const BASE_SETTINGS: Record<string, unknown> = {
  'workbench.colorTheme': 'Default Dark Modern',
  'workbench.startupEditor': 'none',
  'workbench.tips.enabled': false,
  'workbench.secondarySideBar.defaultVisibility': 'hidden',
  'chat.disableAIFeatures': true,
  'telemetry.telemetryLevel': 'off',
  'update.mode': 'none',
  'extensions.autoCheckUpdates': false,
  'extensions.autoUpdate': false,
  'security.workspace.trust.enabled': false,
  'git.enabled': false,
};

/** A window's own files: its workspace, profile and extensions, under `dir`. */
export interface VSCodeSandbox {
  dir: string;
  workspace: string;
  userDataDir: string;
  settingsFile: string;
  settings: Record<string, unknown>;
}

/**
 * Lays out a sandbox in a new temp dir named after `prefix`, and writes its
 * user settings, `settings` over the harness's own. The workspace folder is
 * left for the caller to fill.
 */
export function createSandbox(
  prefix: string,
  settings: Record<string, unknown> = {}
): VSCodeSandbox {
  // A short base path: VS Code's IPC socket lives in the user-data dir on
  // macOS, and a socket path over 104 characters fails with ENOTSOCK.
  const dir = mkdtempSync(path.join(os.tmpdir(), prefix));
  const userDataDir = path.join(dir, 'user-data');
  const settingsFile = path.join(userDataDir, 'User', 'settings.json');
  const allSettings = { ...BASE_SETTINGS, ...settings };
  mkdirSync(path.dirname(settingsFile), { recursive: true });
  writeFileSync(settingsFile, JSON.stringify(allSettings, null, 2));
  return {
    dir,
    workspace: path.join(dir, 'workspace'),
    userDataDir,
    settingsFile,
    settings: allSettings,
  };
}

/** The arguments that open `sandbox` with the extension at `extensionPath`. */
export function launchArgs(
  sandbox: VSCodeSandbox,
  extensionPath: string
): string[] {
  return [
    `--extensionDevelopmentPath=${extensionPath}`,
    `--user-data-dir=${sandbox.userDataDir}`,
    `--extensions-dir=${path.join(sandbox.dir, 'extensions')}`,
    '--disable-gpu',
    '--disable-workspace-trust',
    '--disable-updates',
    '--disable-telemetry',
    '--skip-welcome',
    '--skip-release-notes',
    '--new-window',
    sandbox.workspace,
  ];
}

/** This process's environment, fit for launching VS Code. */
export function launchEnv(): Record<string, string> {
  // VS Code launched with this set starts as plain Node, not as an editor
  const env = { ...process.env } as Record<string, string>;
  delete env.ELECTRON_RUN_AS_NODE;
  return env;
}

export class VSCodeWindow {
  private constructor(
    /** The workbench page, for anything this class does not wrap. */
    readonly page: Page,
    private readonly screenshotDir: string,
    private readonly sandbox: VSCodeSandbox
  ) {}

  /**
   * Wraps the workbench page of the window opened on `sandbox`. Screenshots
   * go to `screenshotDir`.
   */
  static async attach(
    page: Page,
    screenshotDir: string,
    sandbox: VSCodeSandbox
  ): Promise<VSCodeWindow> {
    // Keys and focus behave as in a focused window even when the OS gives
    // focus to another one, as it does when the window is not in front.
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    return new VSCodeWindow(page, screenshotDir, sandbox);
  }

  /**
   * Waits until VS Code has registered Foam's contributions. The palette
   * lists the commands registered when it opens, so a command run before
   * then is not found. Commands are registered with the views, which are
   * drawn.
   */
  async waitForFoamContributions() {
    await this.page
      .getByRole('button', { name: /^Connections/ })
      .waitFor({ timeout: 60_000 });
  }

  /**
   * Foam activates on demand, and VS Code runs a command only once its
   * extension has finished activating, which for Foam includes loading the
   * workspace. So Foam is ready when its What's New page opens. The page and
   * the notice a fresh profile gets are then put away, leaving the window as
   * it started.
   */
  async activateFoam() {
    await this.runCommand("Foam: Show What's New");
    const whatsNew = this.page
      .getByRole('main')
      .getByRole('tab')
      .filter({ hasText: 'WHATS_NEW.md' });
    await whatsNew.waitFor({ timeout: 60_000 });
    const notice = this.page.getByRole('dialog', {
      name: /What's new in Foam/,
    });
    await notice.getByRole('button', { name: 'Dismiss' }).click();
    // clicked, not run from the palette: the page is a webview with focus,
    // and keys sent to it while it loads are lost
    await whatsNew.getByRole('button', { name: /^Close/ }).click();
    await whatsNew.waitFor({ state: 'detached' });
  }

  /** Runs a command from the palette, by its title. */
  async runCommand(title: string) {
    const name = 'Type the name of a command to run.';
    const input = this.page.getByRole('textbox', { name });
    await this.openQuickInput('F1', input);
    await input.fill(`>${title}`);
    // a command with a keybinding carries it in the option's name
    await this.page
      .getByRole('listbox', { name })
      .getByRole('option', { name: new RegExp(`^${escapeRegExp(title)}`) })
      .first()
      .click();
  }

  /** Opens a workspace file in the editor through Quick Open. */
  async openFile(file: string) {
    const input = this.page.getByRole('textbox', {
      name: /^Search files by name/,
    });
    await this.openQuickInput('ControlOrMeta+P', input);
    await input.fill(file);
    const name = path.basename(file);
    await this.page
      .getByRole('option', { name: new RegExp(`^${escapeRegExp(name)}`) })
      .first()
      .click();
    await this.page
      .getByRole('tab', { name: new RegExp(`^${escapeRegExp(name)}`) })
      // the file may be open in more than one editor group
      .first()
      .waitFor();
  }

  /**
   * Presses `key` until `input`, the quick input it opens, is shown. A key
   * pressed in a webview reaches the workbench only once the webview has
   * loaded, and then asynchronously, so it may need pressing again; callers
   * fill the input rather than type, in case focus is still away.
   */
  private async openQuickInput(key: string, input: Locator) {
    for (let attempt = 1; ; attempt++) {
      await this.page.keyboard.press(key);
      try {
        await input.waitFor({ timeout: 5_000 });
        return;
      } catch (error) {
        if (attempt === 3) throw error;
      }
    }
  }

  /** The lines drawn in the editor that has focus, top to bottom. */
  async editorLines(): Promise<string[]> {
    return this.page.evaluate(() => {
      const editor = document.activeElement?.closest('[role="code"]');
      if (!editor) throw new Error('No editor has focus');
      // Monaco gives its rendered lines no role, and `role=code`'s text
      // follows DOM order, which is not line order
      return Array.from(editor.querySelectorAll('.view-line'))
        .map(line => ({
          top: line.getBoundingClientRect().top,
          text: (line.textContent ?? '').replace(/\u00a0/g, ' '),
        }))
        .sort((a, b) => a.top - b.top)
        .map(line => line.text);
    });
  }

  /** Moves the mouse over the first `text` drawn in the focused editor. */
  async hoverText(text: string) {
    const { x, y } = await this.textCenter(text);
    await this.page.mouse.move(x, y);
  }

  /** Clicks the first `text` drawn in the focused editor, putting the cursor there. */
  async clickText(text: string) {
    const { x, y } = await this.textCenter(text);
    await this.page.mouse.click(x, y);
  }

  private async textCenter(text: string): Promise<{ x: number; y: number }> {
    const box = await this.page.evaluate(text => {
      const editor = document.activeElement?.closest('[role="code"]');
      const lines = editor
        ? Array.from(editor.querySelectorAll('.view-line'))
        : [];
      for (const line of lines) {
        const nodes: { node: Text; start: number }[] = [];
        const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
        let content = '';
        while (walker.nextNode()) {
          const node = walker.currentNode as Text;
          nodes.push({ node, start: content.length });
          content += node.data.replace(/\u00a0/g, ' ');
        }
        const index = content.indexOf(text);
        if (index < 0) continue;
        const at = (offset: number) => {
          const hit = [...nodes].reverse().find(n => n.start <= offset)!;
          return [hit.node, offset - hit.start] as const;
        };
        const range = document.createRange();
        range.setStart(...at(index));
        range.setEnd(...at(index + text.length));
        const rect = range.getBoundingClientRect();
        return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      }
      return null;
    }, text);
    if (!box) throw new Error(`"${text}" is not drawn in the focused editor`);
    return box;
  }

  /** The webview frame whose document contains `selector`. */
  async webview(selector: string, { timeout = 30_000 } = {}): Promise<Frame> {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      for (const frame of this.page.frames()) {
        const found = await frame
          .locator(selector)
          .count()
          .catch(() => 0);
        if (found > 0) return frame;
      }
      await new Promise(resolve => setTimeout(resolve, 250));
    }
    throw new Error(`No webview contains ${selector}`);
  }

  /** Changes user settings; VS Code applies them without a reload. */
  async updateSettings(patch: Record<string, unknown>) {
    this.sandbox.settings = { ...this.sandbox.settings, ...patch };
    writeFileSync(
      this.sandbox.settingsFile,
      JSON.stringify(this.sandbox.settings, null, 2)
    );
  }

  /** Reloads the window, keeping its workspace and profile. */
  async reload() {
    const loaded = this.page.waitForEvent('load');
    await this.runCommand('Developer: Reload Window');
    await loaded;
    await this.waitForFoamContributions();
  }

  /** Saves a screenshot of the window in the screenshot dir; returns its path. */
  async screenshot(name: string): Promise<string> {
    const file = path.join(this.screenshotDir, `${slug(name)}.png`);
    await this.page.screenshot({ path: file });
    console.log(`Screenshot: ${file}`);
    return file;
  }
}

/** `text` as a file name. */
export function slug(text: string) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

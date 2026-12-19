import { execFileSync, spawnSync } from 'child_process';
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'fs';
import os from 'os';
import path from 'path';
import { parseArgs } from 'util';
import type { Frame, Page } from 'playwright-core';
import { createSandbox, slug, type VSCodeWindow } from '../vscode-window';
import {
  createRunDir,
  renderReport,
  type Capture,
  type RunInfo,
  type Step,
} from './report';
import {
  close,
  connect,
  isRunning,
  launch,
  OUT_DIR,
  PACKAGE_ROOT,
  readSession,
  REPO_ROOT,
  type Connection,
  type Session,
} from './session';

const FOAM_CLI = path.join(
  REPO_ROOT,
  'packages',
  'foam-cli',
  'out',
  'index.js'
);
const EXTENSION_BUNDLE = path.join(
  PACKAGE_ROOT,
  'out',
  'bundles',
  'extension-node.js'
);

type Role = Parameters<Page['getByRole']>[0];

interface Target {
  role?: string;
  name?: string;
  webview?: string;
}

/** What a step's action gets: the window, its arguments, and its captures. */
interface StepContext {
  window: VSCodeWindow;
  positionals: string[];
  target: Target;
  /** Saves `text`, or a screenshot when there is none; returns the path. */
  capture(name: string, extension: string, text?: string): Promise<string>;
}

interface Action {
  usage: string;
  /** How many positional arguments it takes. */
  positionals: number;
  /** Whether it takes `--role`, `--name` and `--webview`. */
  target?: boolean;
  run(step: StepContext): Promise<void>;
}

const ACTIONS: Record<string, Action> = {
  command: {
    usage: 'command <title>             run a palette command by its title',
    positionals: 1,
    run: ({ window, positionals }) => window.runCommand(positionals[0]),
  },
  'open-file': {
    usage: 'open-file <path>            open a workspace file in the editor',
    positionals: 1,
    run: ({ window, positionals }) => window.openFile(positionals[0]),
  },
  type: {
    usage: 'type <text>                 type into whatever has focus',
    positionals: 1,
    run: ({ window, positionals }) => window.page.keyboard.type(positionals[0]),
  },
  press: {
    usage:
      'press <key>                 press a key, by Playwright name: Enter, Escape, ControlOrMeta+S',
    positionals: 1,
    run: ({ window, positionals }) =>
      window.page.keyboard.press(positionals[0]),
  },
  click: {
    usage:
      'click --role R --name N [--webview SEL]   click an element, found by role and accessible name',
    positionals: 0,
    target: true,
    run: async ({ window, target }) => {
      if (!target.role) throw new UsageError('click needs --role');
      const root = await targetRoot(window, target);
      await root.getByRole(target.role as Role, { name: target.name }).click();
    },
  },
  wait: {
    usage:
      'wait --role R --name N [--webview SEL]    wait until an element is shown, up to 10 s',
    positionals: 0,
    target: true,
    run: async ({ window, target }) => {
      if (!target.role) throw new UsageError('wait needs --role');
      const root = await targetRoot(window, target);
      await root
        .getByRole(target.role as Role, { name: target.name })
        .first()
        .waitFor();
    },
  },
  'click-text': {
    usage:
      'click-text <text>           click text in the editor, putting the cursor there',
    positionals: 1,
    run: ({ window, positionals }) => window.clickText(positionals[0]),
  },
  hover: {
    usage: 'hover <text>                move the mouse over text in the editor',
    positionals: 1,
    run: ({ window, positionals }) => window.hoverText(positionals[0]),
  },
  reload: {
    usage: 'reload                      reload the window',
    positionals: 0,
    run: ({ window }) => window.reload(),
  },
  screenshot: {
    usage: 'screenshot <name>           save a screenshot of the window',
    positionals: 1,
    run: async ({ positionals, capture }) => {
      await capture(positionals[0], '.png');
    },
  },
  snapshot: {
    usage:
      'snapshot <name> [--role R --name N] [--webview SEL]   save the accessibility tree of the window, an element or a webview',
    positionals: 1,
    target: true,
    run: async ({ window, positionals, target, capture }) => {
      const root = await targetRoot(window, target);
      const element = target.role
        ? root.getByRole(target.role as Role, { name: target.name })
        : root.locator('body');
      const text = await element.ariaSnapshot();
      console.log(text);
      console.log(await capture(positionals[0], '.aria.yml', text));
    },
  },
  lines: {
    usage: "lines <name>                save the focused editor's lines",
    positionals: 1,
    run: async ({ window, positionals, capture }) => {
      const text = (await window.editorLines()).join('\n');
      console.log(text);
      console.log(await capture(positionals[0], '.txt', text));
    },
  },
};

const USAGE = `Usage: yarn verify-foam <action> [arguments]

Drives a VS Code window running this checkout's Foam, one action per call,
and records every step in a report a reviewer can read.

  open <folder>               open a copy of <folder> in a new window
  status                      say whether a window is open, and where its evidence is
  close                       close the window and remove its copy; the evidence stays
${Object.values(ACTIONS)
  .map(action => `  ${action.usage}`)
  .join('\n')}
  foam <arguments>            run the foam CLI on the window's workspace copy
`;

class UsageError extends Error {}

async function main(argv: string[]): Promise<number> {
  const [action, ...args] = argv;
  try {
    switch (action) {
      case 'open':
        return await open(args);
      case 'status':
        return await status();
      case 'close':
        return await closeWindow();
      case 'foam':
        return runFoamCli(requireSession(), args);
      case undefined:
      case 'help':
      case '--help':
        console.log(USAGE);
        return action === undefined ? 2 : 0;
    }
    const spec = ACTIONS[action];
    if (!spec) throw new UsageError(`Unknown action: ${action}`);
    const { positionals, values } = parseArgs({
      args,
      allowPositionals: true,
      options: spec.target
        ? {
            role: { type: 'string' },
            name: { type: 'string' },
            webview: { type: 'string' },
          }
        : {},
    });
    if (positionals.length !== spec.positionals) {
      throw new UsageError(`Usage: yarn verify-foam ${spec.usage}`);
    }
    return await runStep(requireSession(), argv, (window, capture) =>
      spec.run({ window, positionals, target: values as Target, capture })
    );
  } catch (error) {
    if (error instanceof UsageError || isParseArgsError(error)) {
      console.error((error as Error).message);
      return 2;
    }
    console.error((error as Error).message);
    return 1;
  }
}

async function open(args: string[]): Promise<number> {
  if (args.length !== 1)
    throw new UsageError('Usage: yarn verify-foam open <folder>');
  const existing = readSession();
  if (existing) {
    console.error(
      `A window is already open on ${existing.run.source}. Run \`yarn verify-foam close\` first.`
    );
    return 1;
  }
  const source = path.resolve(invokedFrom(), args[0]);
  if (!existsSync(source) || !statSync(source).isDirectory()) {
    throw new UsageError(`Not a folder: ${args[0]}`);
  }
  if (!existsSync(EXTENSION_BUNDLE)) {
    console.error('The extension is not built. Run `yarn build` first.');
    return 1;
  }

  // A short base path: VS Code's IPC socket lives in the user-data dir on
  // macOS, and a socket path over 104 characters fails with ENOTSOCK.
  const sandbox = createSandbox(
    mkdtempSync(path.join(os.tmpdir(), 'foam-verify-'))
  );
  cpSync(source, sandbox.workspace, { recursive: true });
  const now = localTime(new Date());
  const evidenceDir = createRunDir(
    OUT_DIR,
    `${now.replace(/:/g, '-')}-${path.basename(source)}`
  );
  const run: RunInfo = {
    source: fromRepoRoot(source),
    commit: describeCheckout(),
    bundleBuiltAt: forReading(localTime(statSync(EXTENSION_BUNDLE).mtime)),
    openedAt: forReading(now),
  };
  writeFileSync(path.join(evidenceDir, 'steps.json'), '[]');

  const session = await launch(sandbox, evidenceDir, run);
  const code = await runStep(
    session,
    ['open', run.source],
    async window => {
      await window.waitForFoamContributions();
      await window.activateFoam();
    },
    { timeout: 60_000 }
  );
  if (code !== 0) {
    await close(session);
    console.error('The window was closed.');
    return code;
  }
  console.log(`Opened a copy of ${run.source}: ${sandbox.workspace}`);
  console.log(`Report: ${path.join(evidenceDir, 'report.md')}`);
  return 0;
}

async function status(): Promise<number> {
  const session = readSession();
  if (!session) {
    console.log('No window is open.');
    return 0;
  }
  const where = `Workspace: ${session.sandbox.workspace}\nReport: ${path.join(session.evidenceDir, 'report.md')}`;
  if (!isRunning(session.pid)) {
    console.log(
      `The window on ${session.run.source} has exited. Run \`yarn verify-foam close\` to clean up.\n${where}`
    );
    return 1;
  }
  try {
    const { browser } = await connect(session, { timeout: 5_000 });
    await browser.close();
  } catch {
    console.log(
      `The window on ${session.run.source} is not responding. Run \`yarn verify-foam close\`.\n${where}`
    );
    return 1;
  }
  console.log(`A window is open on ${session.run.source}.\n${where}`);
  return 0;
}

async function closeWindow(): Promise<number> {
  const session = readSession();
  if (!session) {
    console.log('No window is open.');
    return 0;
  }
  await close(session);
  console.log(`Closed. Report: ${path.join(session.evidenceDir, 'report.md')}`);
  return 0;
}

type CaptureFn = StepContext['capture'];

/**
 * Connects to the window, runs `act`, and records it as the next step. A
 * failure is recorded with a screenshot of the window as it was.
 */
async function runStep(
  session: Session,
  args: string[],
  act: (window: VSCodeWindow, capture: CaptureFn) => Promise<void>,
  { timeout = 10_000 } = {}
): Promise<number> {
  const steps = readSteps(session);
  const step: Step = { args, captures: [] };
  steps.push(step);
  const prefix = String(steps.length).padStart(2, '0');
  let connection: Connection | undefined;
  const capture: CaptureFn = async (name, extension, text) => {
    const base = `${prefix}-${slug(name)}`;
    const file = `${base}${extension}`;
    if (text === undefined) {
      await connection!.window.screenshot(base);
      step.captures.push({ file });
    } else {
      writeFileSync(path.join(session.evidenceDir, file), text);
      step.captures.push({ file, text });
    }
    return path.join(session.evidenceDir, file);
  };
  try {
    connection = await connect(session, { timeout });
    await act(connection.window, capture);
    return 0;
  } catch (error) {
    step.error = summarize(error as Error);
    console.error(step.error);
    if (connection) await capture('failure', '.png').catch(() => undefined);
    return 1;
  } finally {
    await connection?.browser.close();
    writeSteps(session, steps);
  }
}

/** Runs the foam CLI on the workspace copy, and records it as a step. */
function runFoamCli(session: Session, args: string[]): number {
  if (!existsSync(FOAM_CLI)) {
    console.error('The foam CLI is not built. Run `yarn build` first.');
    return 1;
  }
  const result = spawnSync(process.execPath, [FOAM_CLI, ...args], {
    cwd: session.sandbox.workspace,
    env: { ...process.env, FOAM_WORKSPACE: session.sandbox.workspace },
    encoding: 'utf8',
  });
  process.stdout.write(result.stdout);
  process.stderr.write(result.stderr);
  const steps = readSteps(session);
  const prefix = String(steps.length + 1).padStart(2, '0');
  const captures: Capture[] = [];
  for (const [stream, text] of [
    ['stdout', result.stdout],
    ['stderr', result.stderr],
  ] as const) {
    if (stream === 'stdout' || text) {
      const file = `${prefix}-${stream}.txt`;
      writeFileSync(path.join(session.evidenceDir, file), text);
      captures.push({ file, text: text.trimEnd() });
    }
  }
  const exitCode = result.status ?? 1;
  steps.push({ args: ['foam', ...args], captures, exitCode });
  writeSteps(session, steps);
  return exitCode;
}

function requireSession(): Session {
  const session = readSession();
  if (!session) {
    throw new Error(
      'No window is open. Run `yarn verify-foam open <folder>` first.'
    );
  }
  return session;
}

function readSteps(session: Session): Step[] {
  return JSON.parse(
    readFileSync(path.join(session.evidenceDir, 'steps.json'), 'utf8')
  ) as Step[];
}

function writeSteps(session: Session, steps: Step[]) {
  writeFileSync(
    path.join(session.evidenceDir, 'steps.json'),
    JSON.stringify(steps, null, 2)
  );
  writeFileSync(
    path.join(session.evidenceDir, 'report.md'),
    renderReport(session.run, steps)
  );
}

async function targetRoot(
  window: VSCodeWindow,
  target: Target
): Promise<Page | Frame> {
  return target.webview ? window.webview(target.webview) : window.page;
}

/** `file` as the report's commands, run from the repo root, can name it. */
function fromRepoRoot(file: string): string {
  const relative = path.relative(REPO_ROOT, file);
  return relative.startsWith('..') ? file : relative || '.';
}

/** The directory the command was typed in; yarn runs scripts elsewhere. */
function invokedFrom(): string {
  return process.env.INIT_CWD ?? process.cwd();
}

function describeCheckout(): string {
  const git = (...args: string[]) =>
    execFileSync('git', ['-C', REPO_ROOT, ...args], {
      encoding: 'utf8',
    }).trim();
  const commit = git('rev-parse', '--short', 'HEAD');
  return git('status', '--porcelain')
    ? `${commit}, with uncommitted changes`
    : commit;
}

/** Playwright's message, without its call log past the first entry. */
function summarize(error: Error): string {
  const lines = error.message.split('\n');
  const log = lines.findIndex(line => line.startsWith('Call log:'));
  return (log < 0 ? lines : lines.slice(0, log + 2)).join('\n').trim();
}

function isParseArgsError(error: unknown): boolean {
  return (
    error instanceof Error &&
    'code' in error &&
    String(error.code).startsWith('ERR_PARSE_ARGS')
  );
}

/** `date` in this machine's time zone, as `2026-12-19T15:04:05`. */
function localTime(date: Date): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 19);
}

/** A `localTime` as `2026-12-19 15:04`. */
function forReading(time: string): string {
  return time.slice(0, 16).replace('T', ' ');
}

void main(process.argv.slice(2)).then(code => {
  process.exitCode = code;
});

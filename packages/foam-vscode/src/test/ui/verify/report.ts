import { mkdirSync } from 'fs';
import path from 'path';

/** The command a step is reported as, for pasting from the repo root. */
const COMMAND = 'yarn verify-foam';

/** What a run verified, for the report's header. */
export interface RunInfo {
  /** The folder the window was opened on, as given. */
  source: string;
  /** The checkout's commit, and whether it had uncommitted changes. */
  commit: string;
  /** When the extension bundle the window ran was built. */
  bundleBuiltAt: string;
  openedAt: string;
}

/** A file a step saved in the evidence folder; text is shown inline. */
export interface Capture {
  /** Relative to the evidence folder. */
  file: string;
  /** The file's content, for anything that is not an image. */
  text?: string;
}

/** One action of a run, as recorded. */
export interface Step {
  /** The action and its arguments, as given. */
  args: string[];
  captures: Capture[];
  /** The exit code of a `foam` CLI step. */
  exitCode?: number;
  /** Why the step failed, when it did. */
  error?: string;
}

/** The run as Markdown: what was verified, then every step in order. */
export function renderReport(run: RunInfo, steps: Step[]): string {
  const header = [
    `# Verification of \`${run.source}\``,
    '',
    `- Checkout: ${run.commit}`,
    `- Extension built: ${run.bundleBuiltAt}`,
    `- Opened: ${run.openedAt}`,
  ];
  return [...header, ...steps.flatMap(renderStep)].join('\n') + '\n';
}

function renderStep(step: Step, index: number): string[] {
  const lines = [
    '',
    `## ${index + 1}. ${step.args[0]}${step.error ? ' (failed)' : ''}`,
    '',
    fence([COMMAND, ...step.args.map(shellQuote)].join(' '), 'sh'),
  ];
  if (step.error) {
    lines.push('', '**Failed:**', '', fence(step.error, 'text'));
  }
  for (const capture of step.captures) {
    lines.push('', ...renderCapture(capture));
  }
  if (step.exitCode !== undefined) {
    lines.push('', `Exit code: ${step.exitCode}`);
  }
  return lines;
}

function renderCapture(capture: Capture): string[] {
  const name = path.basename(capture.file, path.extname(capture.file));
  if (capture.text === undefined) {
    return [`![${name}](${capture.file})`];
  }
  const language = capture.file.endsWith('.yml') ? 'yaml' : 'text';
  return [`\`${capture.file}\`:`, '', fence(capture.text, language)];
}

/** `text` in a code block whose fence no run of backticks in it closes. */
function fence(text: string, language: string): string {
  const longestRun = Math.max(
    0,
    ...(text.match(/`+/g) ?? []).map(run => run.length)
  );
  const marks = '`'.repeat(Math.max(3, longestRun + 1));
  return `${marks}${language}\n${text}\n${marks}`;
}

function shellQuote(arg: string): string {
  if (/^[\w@%+=:,./-]+$/.test(arg)) {
    return arg;
  }
  return `'${arg.replace(/'/g, `'\\''`)}'`;
}

/**
 * Creates `<base>/<name>` for a new run's evidence, or `<name>-2`, `-3`…
 * when an earlier run has the name, and returns its path.
 */
export function createRunDir(base: string, name: string): string {
  mkdirSync(base, { recursive: true });
  for (let attempt = 1; ; attempt++) {
    const dir = path.join(base, attempt === 1 ? name : `${name}-${attempt}`);
    try {
      mkdirSync(dir);
      return dir;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
  }
}

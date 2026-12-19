import { ITelemetryReporter, bucketDuration } from '@foam/core';

export const KNOWN_COMMANDS = new Set([
  'export',
  'lint',
  'list',
  'note',
  'outline',
  'links',
  'connections',
  'graph',
  'daily',
  'tag',
  'grep',
  'search',
  'query',
  'rename',
  'update',
  'mcp',
  'config',
]);

const TELEMETRY_SKIP_COMMANDS = new Set([
  'config',
  'help',
  '--help',
  '-h',
  '--version',
  '-v',
]);

/**
 * True when this invocation should bypass telemetry entirely: no consent
 * prompt, no `cli.command-invoked` event.
 */
export function shouldSkipTelemetry(
  command: string | undefined,
  commandArgs: readonly string[] = []
): boolean {
  if (command === undefined) return true;
  if (TELEMETRY_SKIP_COMMANDS.has(command)) return true;
  if (!KNOWN_COMMANDS.has(command)) return true;
  if (commandArgs.includes('--help') || commandArgs.includes('-h')) return true;
  return false;
}

/**
 * `telemetryProperties` are attached to `cli.command-invoked`. Their values
 * must be enum-shaped / bounded — never user-defined strings.
 */
export type CommandRunResult =
  number | { exitCode: number; telemetryProperties?: Record<string, string> };

export interface WithTelemetryOptions {
  command: string;
  /**
   * This wrapper does not touch consent. Pass `NoopTelemetryReporter` when
   * telemetry should be off.
   */
  reporter: ITelemetryReporter;
  run: (reporter: ITelemetryReporter) => Promise<CommandRunResult>;
}

/**
 * Measures duration, captures the exit code, and emits `cli.command-invoked`
 * on completion.
 */
export async function withTelemetry(
  opts: WithTelemetryOptions
): Promise<number> {
  const { reporter } = opts;
  const startedAt = Date.now();
  let exitCode = 1;
  let extraProps: Record<string, string> | undefined;
  try {
    const result = await opts.run(reporter);
    if (typeof result === 'number') {
      exitCode = result;
    } else {
      exitCode = result.exitCode;
      extraProps = result.telemetryProperties;
    }
  } finally {
    const durationBucket = bucketDuration(Date.now() - startedAt);
    reporter.trackEvent('cli.command-invoked', {
      command: opts.command,
      durationBucket,
      exitCode: String(exitCode),
      ...extraProps,
    });
    await reporter.dispose();
  }
  return exitCode;
}

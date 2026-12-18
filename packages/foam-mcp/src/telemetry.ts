import { ITelemetryReporter, bucketDuration } from '@foam/core';

/**
 * Wraps a tool handler to fire `mcp.tool-invoked` (and `mcp.error` on
 * failure) for every invocation. The provided `onInvoked` callback fires
 * after every successful or failed invocation.
 *
 * A result with `isError: true` counts as a failure.
 */
export function withToolTelemetry<TArgs, TResult>(
  reporter: ITelemetryReporter,
  toolName: string,
  onInvoked: () => void,
  handler: (args: TArgs) => Promise<TResult>
): (args: TArgs) => Promise<TResult> {
  return async args => {
    const startedAt = Date.now();
    let outcome: 'success' | 'error' = 'success';
    let result: TResult;
    try {
      result = await handler(args);
      if ((result as { isError?: boolean })?.isError === true) {
        outcome = 'error';
      }
      return result;
    } catch (e) {
      outcome = 'error';
      reporter.trackError('tool-dispatch', e, { tool: toolName });
      throw e;
    } finally {
      const durationBucket = bucketDuration(Date.now() - startedAt);
      reporter.trackEvent('mcp.tool-invoked', {
        tool: toolName,
        durationBucket,
        outcome,
      });
      onInvoked();
    }
  };
}

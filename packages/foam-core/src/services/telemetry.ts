export interface ITelemetryReporter {
  trackEvent(name: string, properties?: Record<string, string>): void;
  trackError(
    context: string,
    error: unknown,
    properties?: Record<string, string>
  ): void;
  /**
   * Returns a sibling reporter that emits events tagged with a different
   * component — only the `foam.component` tag differs.
   */
  forComponent(
    component: string,
    forkOpts?: { autoFlush?: { maxQueueSize: number } }
  ): ITelemetryReporter;
  /**
   * Returns a sibling reporter that suppresses identity-revealing common
   * properties (the installation ID, the OS platform, the Node version).
   */
  anonymous(): ITelemetryReporter;
  /**
   * Releases any resources held by this reporter and ensures pending work
   * (queued events, in-flight POSTs, etc.) is completed. Must be safe to
   * call multiple times and on a never-used reporter.
   */
  dispose(): Promise<void>;
}

export const NoopTelemetryReporter: ITelemetryReporter = {
  trackEvent() {},
  trackError() {},
  forComponent() {
    return NoopTelemetryReporter;
  },
  anonymous() {
    return NoopTelemetryReporter;
  },
  async dispose() {},
};

export class InMemoryTelemetryReporter implements ITelemetryReporter {
  readonly events: Array<{
    name: string;
    properties?: Record<string, string>;
  }> = [];
  readonly errors: Array<{
    context: string;
    errorType: string;
    properties?: Record<string, string>;
  }> = [];

  trackEvent(name: string, properties?: Record<string, string>): void {
    this.events.push({ name, properties });
  }

  trackError(
    context: string,
    error: unknown,
    properties?: Record<string, string>
  ): void {
    const errorType =
      error instanceof Error ? error.constructor.name : 'UnknownError';
    this.errors.push({ context, errorType, properties });
  }

  forComponent(): ITelemetryReporter {
    return new InMemoryTelemetryReporter();
  }

  anonymous(): ITelemetryReporter {
    return new InMemoryTelemetryReporter();
  }

  async dispose(): Promise<void> {}

  reset(): void {
    this.events.length = 0;
    this.errors.length = 0;
  }
}

export type WorkspaceSizeBucket =
  | '0'
  | '1-10'
  | '11-50'
  | '51-200'
  | '201-500'
  | '501-1000'
  | '1001-2000'
  | '2001-5000'
  | '5001-10000'
  | '10000+';

export function bucketNoteCount(count: number): WorkspaceSizeBucket {
  if (count === 0) return '0';
  if (count <= 10) return '1-10';
  if (count <= 50) return '11-50';
  if (count <= 200) return '51-200';
  if (count <= 500) return '201-500';
  if (count <= 1000) return '501-1000';
  if (count <= 2000) return '1001-2000';
  if (count <= 5000) return '2001-5000';
  if (count <= 10000) return '5001-10000';
  return '10000+';
}

export type DurationBucket =
  '0-10ms' | '11-50ms' | '51-300ms' | '301-1000ms' | '1-5s' | '5-30s' | '30s+';

export function bucketDuration(ms: number): DurationBucket {
  if (ms <= 10) return '0-10ms';
  if (ms <= 50) return '11-50ms';
  if (ms <= 300) return '51-300ms';
  if (ms <= 1000) return '301-1000ms';
  if (ms <= 5000) return '1-5s';
  if (ms <= 30000) return '5-30s';
  return '30s+';
}

/**
 * Not a secret: ingestion-only credentials — anyone can write events, no one
 * can read them via this string
 */
export const TELEMETRY_CONNECTION_STRING =
  'InstrumentationKey=58799bee-3769-4118-87f7-00947bd5db7b;IngestionEndpoint=https://northeurope-2.in.applicationinsights.azure.com/;LiveEndpoint=https://northeurope.livediagnostics.monitor.azure.com/;ApplicationId=dc5e45aa-1fb1-4ff5-9924-0ca0ef60f43f';

export const TELEMETRY_FIRST_RUN_NOTICE = `Foam collects anonymous usage data to help improve the tool — which
commands the user runs, how long they take, and the bucketed size of
the workspace (e.g. "201-500 notes", never the actual count). Foam
never collects note content, file names, paths, or anything that could
identify the user. See https://docs.foam.md/user/tools/telemetry
for full details.

Telemetry is on by default. It can be disabled now (n), left
on (Y), or changed later by updating the config or with FOAM_TELEMETRY=0.`;

export const TELEMETRY_NON_INTERACTIVE_NOTICE = 'Foam telemetry is on.';

/**
 * Outcome of the first-run consent flow, emitted as the `consent` property
 * on `cli.first-run`.
 *
 * `granted` / `declined` come from an interactive prompt.
 *
 * `default_on` describes the non-interactive default: telemetry runs for the
 * session but no choice is persisted.
 */
export type ConsentValue = 'granted' | 'declined' | 'default_on';

export type ConsentInput =
  | {
      /** A previous run already recorded a choice. */
      kind: 'subsequent-run';
      storedConsent: boolean;
      envOverride: boolean | undefined;
    }
  | {
      /** First run, prompt was shown and the user answered. */
      kind: 'first-run-prompted';
      promptResult: 'granted' | 'declined';
      envOverride: boolean | undefined;
    }
  | {
      /** First run, but no prompt was possible (no TTY, CI, piped stdin). */
      kind: 'first-run-no-prompt';
      envOverride: boolean | undefined;
    }
  | {
      /**
       * First run, but the env var was set so the prompt was skipped — the
       * user answered via env. Treated as ephemeral: callers should not
       * persist this and should suppress `cli.first-run`.
       */
      kind: 'first-run-env-override';
      envOverride: boolean;
    };

/**
 * - `enabled`: whether telemetry is on for the rest of this process.
 * - `consent`: the `ConsentValue` to emit with `cli.first-run`. Defined only
 *   on the two first-run variants; on subsequent runs no first-run event
 *   should fire, so `consent` is undefined.
 */
export interface ConsentDecision {
  enabled: boolean;
  consent: ConsentValue | undefined;
}

/**
 * Precedence: env var override > stored value (subsequent run) or prompt
 * result / default (first run).
 *
 * Pure — no I/O, no env reads.
 */
export function decideConsent(input: ConsentInput): ConsentDecision {
  switch (input.kind) {
    case 'subsequent-run': {
      const enabled = input.envOverride ?? input.storedConsent;
      return { enabled, consent: undefined };
    }
    case 'first-run-prompted': {
      const promptedEnabled = input.promptResult === 'granted';
      const enabled = input.envOverride ?? promptedEnabled;
      return {
        enabled,
        consent: promptedEnabled ? 'granted' : 'declined',
      };
    }
    case 'first-run-no-prompt': {
      const enabled = input.envOverride ?? true;
      return { enabled, consent: 'default_on' };
    }
    case 'first-run-env-override': {
      return { enabled: input.envOverride, consent: undefined };
    }
  }
}

export interface AppInsightsConnection {
  instrumentationKey: string;
  ingestionEndpoint: string;
  liveEndpoint?: string;
  applicationId?: string;
}

/**
 * Throws on missing required fields (`InstrumentationKey`,
 * `IngestionEndpoint`).
 */
export function parseAppInsightsConnectionString(
  connectionString: string
): AppInsightsConnection {
  const pairs = connectionString
    .split(';')
    .map(p => p.trim())
    .filter(p => p.length > 0);

  const parsed: Record<string, string> = {};
  for (const pair of pairs) {
    const eqIdx = pair.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = pair.slice(0, eqIdx).trim();
    const value = pair.slice(eqIdx + 1).trim();
    parsed[key.toLowerCase()] = value;
  }

  const instrumentationKey = parsed['instrumentationkey'];
  const ingestionEndpoint = parsed['ingestionendpoint'];

  if (!instrumentationKey) {
    throw new Error(
      'App Insights connection string is missing InstrumentationKey'
    );
  }
  if (!ingestionEndpoint) {
    throw new Error(
      'App Insights connection string is missing IngestionEndpoint'
    );
  }

  return {
    instrumentationKey,
    ingestionEndpoint: ingestionEndpoint.replace(/\/$/, ''),
    liveEndpoint: parsed['liveendpoint']?.replace(/\/$/, ''),
    applicationId: parsed['applicationid'],
  };
}

/**
 * The caller is responsible for filtering out forbidden properties (user
 * paths, file names, etc.) — {@link buildAppInsightsEnvelope} does not
 * sanitize.
 */
export interface AppInsightsEventInput {
  instrumentationKey: string;
  eventName: string;
  properties?: Record<string, string>;
  /** ISO-8601 timestamp */
  timestamp: string;
  /** Appears in `tags["ai.internal.sdkVersion"]` */
  sdkVersion?: string;
  /** Anonymous user id — appears in `tags["ai.user.id"]` */
  userId?: string;
}

/**
 * Builds a single App Insights "Event" telemetry envelope ready to POST to
 * the ingestion endpoint as a JSON line. Pure — returns a plain object.
 */
export function buildAppInsightsEnvelope(
  input: AppInsightsEventInput
): Record<string, unknown> {
  const tags: Record<string, string> = {};
  if (input.sdkVersion) tags['ai.internal.sdkVersion'] = input.sdkVersion;
  if (input.userId) tags['ai.user.id'] = input.userId;

  return {
    name: `Microsoft.ApplicationInsights.${input.instrumentationKey.replace(/-/g, '')}.Event`,
    time: input.timestamp,
    iKey: input.instrumentationKey,
    tags,
    data: {
      baseType: 'EventData',
      baseData: {
        ver: 2,
        name: input.eventName,
        properties: input.properties ?? {},
      },
    },
  };
}

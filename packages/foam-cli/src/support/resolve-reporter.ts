import {
  ConsentInput,
  ITelemetryReporter,
  NoopTelemetryReporter,
  decideConsent,
} from '@foam/core';
import { promptFirstRunConsent } from './first-run';
import { State } from './state';
import {
  readEnvTelemetryOverride,
  readRawUserConfig,
  writeRawUserConfig,
} from './user-config';
import { shouldSkipTelemetry } from './with-telemetry';

export interface ResolveReporterOptions {
  /**
   * Command name parsed from argv, or undefined when none was given.
   */
  command: string | undefined;
  /**
   * Args after the command word
   */
  commandArgs?: readonly string[];
  buildReporter: (installationId: string) => ITelemetryReporter;
  /** Replaces the first-run prompt. */
  promptOverride?: () => Promise<'granted' | 'declined' | 'no-prompt'>;
}

/**
 * Resolves consent and returns the effective reporter for this CLI invocation.
 *
 *  - decides consent from env / stored config / first-run prompt
 *  - fires `cli.first-run` and persists the durable signal when one exists
 *  - creates the installation ID (only when telemetry will actually run)
 *  - returns either the built reporter (with ID baked in) or the noop
 */
export async function resolveCliReporter(
  opts: ResolveReporterOptions
): Promise<ITelemetryReporter> {
  if (shouldSkipTelemetry(opts.command, opts.commandArgs)) {
    return NoopTelemetryReporter;
  }

  const input = await resolveConsentInput(opts.promptOverride);
  const decision = decideConsent(input);

  const consent = decision.consent;
  if (consent !== undefined) {
    const priorConsentEvent = State.read().consentEventFired;
    const newConsentState =
      input.kind === 'first-run-prompted' ? 'user' : 'tty';
    const shouldEmit = shouldEmitConsentEvent(
      priorConsentEvent,
      newConsentState
    );

    if (shouldEmit) {
      const parent = opts.buildReporter('');
      const anonReporter = parent.anonymous();
      await parent.dispose();

      anonReporter.trackEvent('cli.first-run', { consent });
      await anonReporter.dispose();

      State.patch({ consentEventFired: newConsentState });
    }

    if (input.kind === 'first-run-prompted') {
      const userSaid = consent !== 'declined';
      persistConsent(userSaid);
    }
  }

  return decision.enabled
    ? opts.buildReporter(State.getOrCreateInstallationId().id)
    : NoopTelemetryReporter;
}

function shouldEmitConsentEvent(
  prior: 'tty' | 'user' | undefined,
  incoming: 'tty' | 'user'
): boolean {
  if (prior === undefined) return true;
  if (prior === 'tty' && incoming === 'user') return true;
  return false;
}

async function resolveConsentInput(
  promptOverride?: () => Promise<'granted' | 'declined' | 'no-prompt'>
): Promise<ConsentInput> {
  const envOverride = readEnvTelemetryOverride();
  const rawConfig = readRawUserConfig();
  const storedRaw = rawConfig['telemetry.enabled'];

  if (typeof storedRaw === 'boolean') {
    return { kind: 'subsequent-run', storedConsent: storedRaw, envOverride };
  }

  if (envOverride !== undefined) {
    return { kind: 'first-run-env-override', envOverride };
  }

  const prompt = promptOverride ?? promptFirstRunConsent;
  const result = await prompt();
  if (result === 'no-prompt') {
    return { kind: 'first-run-no-prompt', envOverride };
  }
  return { kind: 'first-run-prompted', promptResult: result, envOverride };
}

function persistConsent(enabled: boolean): void {
  const raw = readRawUserConfig();
  raw['telemetry.enabled'] = enabled;
  writeRawUserConfig(raw);
}

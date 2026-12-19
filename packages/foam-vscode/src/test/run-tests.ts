import os from 'os';
import path from 'path';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'fs';
import { runTests } from '@vscode/test-electron';
import {
  E2E_RESULT_FILE_ENV,
  getE2eCompletionFailure,
} from './support/e2e-run-result';
import {
  VSCODE_TEST_VERSION,
  getVSCodePlatform,
} from './support/vscode-version';

async function main() {
  try {
    console.log('Running e2e tests');
    // The folder containing the Extension Manifest package.json
    // Passed to `--extensionDevelopmentPath`
    const extensionDevelopmentPath = path.join(__dirname, '..', '..');
    // The path to the extension test script
    // Passed to --extensionTestsPath
    const extensionTestsPath = path.join(__dirname, 'suite');

    const testWorkspace = path.join(
      extensionDevelopmentPath,
      '.test-workspace'
    );

    // A short base path: VS Code's IPC socket lives in the user-data dir on
    // macOS, and a socket path over 103 characters fails with ENOTSOCK.
    const userDataDir = mkdtempSync(path.join(os.tmpdir(), 'foam-e2e-'));
    const userSettingsDir = path.join(userDataDir, 'User');
    mkdirSync(userSettingsDir, { recursive: true });
    // Local file history races with test files being deleted during cleanup
    // and produces ENOENT errors in the output.
    writeFileSync(
      path.join(userSettingsDir, 'settings.json'),
      JSON.stringify({ 'workbench.localHistory.enabled': false })
    );

    const resultFile = path.join(userDataDir, 'foam-e2e-result');

    // VS Code launched with this set starts as plain Node, not as an editor
    delete process.env.ELECTRON_RUN_AS_NODE;

    // Download VS Code, unzip it and run the integration test
    await runTests({
      extensionDevelopmentPath,
      extensionTestsPath,
      extensionTestsEnv: { [E2E_RESULT_FILE_ENV]: resultFile },
      launchArgs: [
        testWorkspace,
        `--user-data-dir=${userDataDir}`,
        '--disable-gpu',
        '--disable-extensions',
        '--disable-workspace-trust',
        '--disable-updates',
      ],
      platform: getVSCodePlatform(),
      version: VSCODE_TEST_VERSION,
    });

    const failure = getE2eCompletionFailure(
      existsSync(resultFile) ? readFileSync(resultFile, 'utf8') : undefined
    );
    rmSync(userDataDir, { recursive: true, force: true, maxRetries: 3 });
    if (failure) {
      throw new Error(failure);
    }
  } catch (err) {
    console.log('Error occurred while running Foam e2e tests:', err);
    process.exit(1);
  }
}

void main();

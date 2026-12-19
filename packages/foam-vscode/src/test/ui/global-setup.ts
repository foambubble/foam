import path from 'path';
import type { TestProject } from 'vitest/node' with {
  'resolution-mode': 'import',
};
import { downloadTestVSCode } from '../support/vscode-version';

declare module 'vitest' {
  export interface ProvidedContext {
    /** The VS Code executable UI tests launch. */
    vscodeExecutable: string;
    /** This package's root, passed as `--extensionDevelopmentPath`. */
    extensionDevelopmentPath: string;
    /** Where screenshots go, one folder per test. */
    uiTestResultsDir: string;
  }
}

export default async function setup(project: TestProject) {
  const root = project.config.root;
  project.provide('vscodeExecutable', await downloadTestVSCode(root));
  project.provide('extensionDevelopmentPath', root);
  project.provide(
    'uiTestResultsDir',
    path.join(root, 'out', 'ui-test-results')
  );
}

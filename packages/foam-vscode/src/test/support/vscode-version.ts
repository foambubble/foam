import path from 'path';
import { downloadAndUnzipVSCode } from '@vscode/test-electron';

/** The VS Code build the e2e and UI test tiers download and run. */
export const VSCODE_TEST_VERSION = '1.136.0';

/** `@vscode/test-electron`'s name for this machine's VS Code build. */
export function getVSCodePlatform(): string {
  switch (process.platform) {
    case 'darwin':
      return process.arch === 'arm64' ? 'darwin-arm64' : 'darwin';
    case 'win32':
      return process.arch === 'arm64'
        ? 'win32-arm64-archive'
        : 'win32-x64-archive';
    default: // linux
      return process.arch === 'arm64' ? 'linux-arm64' : 'linux-x64';
  }
}

/**
 * Downloads the pinned build into `<packageRoot>/.vscode-test`, unless it is
 * there already, and returns the path of its executable.
 */
export function downloadTestVSCode(packageRoot: string): Promise<string> {
  return downloadAndUnzipVSCode({
    version: VSCODE_TEST_VERSION,
    platform: getVSCodePlatform(),
    cachePath: path.join(packageRoot, '.vscode-test'),
  });
}

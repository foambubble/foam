import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'jsonc-parser';
import { IFoamConfig, foamConfigFromVsCodeSettings } from '@foam/core';

export function readFoamConfig(workspaceDir: string): IFoamConfig {
  const settingsPath = path.join(workspaceDir, '.vscode', 'settings.json');
  let settings: unknown = {};

  try {
    // JSONC, as VS Code reads it: a malformed file yields what could be read.
    settings = parse(fs.readFileSync(settingsPath, 'utf8'));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw e;
    }
  }

  return foamConfigFromVsCodeSettings(settings);
}

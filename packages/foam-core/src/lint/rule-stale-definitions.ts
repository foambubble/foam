import { LintIssue, LintRule } from './lint';
import { generateLinkReferences } from './generate-link-references';
import type { WikilinkDefinitionSetting } from '../config';

export function staleDefinitionsRule(
  setting: Exclude<WikilinkDefinitionSetting, 'off'>
): LintRule {
  return {
    id: 'stale-definitions',
    check(note, text, eol, workspace) {
      const edits = generateLinkReferences(note, text, eol, workspace, setting);
      return edits.map(
        edit =>
          ({
            code: 'stale-definitions',
            message: 'Wikilink reference definitions are missing or outdated',
            range: edit.range,
            fix: [{ uri: note.uri, edit }],
          } satisfies LintIssue)
      );
    },
  };
}

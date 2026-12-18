/*global markdownit:readonly*/

import markdownItRegex from 'markdown-it-regex';
import { FoamWorkspace } from '@foam/core';
import { Logger } from '@foam/core';

export const markdownItFoamTags = (
  md: markdownit,
  workspace: FoamWorkspace
) => {
  return md.use(markdownItRegex, {
    name: 'foam-tags',
    regex: /(?<=^|\s)(#[0-9]*[\p{L}/_-][\p{L}\p{N}/_-]*)/u,
    replace: (tag: string) => {
      try {
        return getFoamTag(tag);
      } catch (e) {
        Logger.error(
          `Error while creating link for ${tag} in Preview panel`,
          e
        );
        return getFoamTag(tag);
      }
    },
  });
};

// The preview can't run commands: https://github.com/microsoft/vscode/issues/102532
const getFoamTag = (content: string) =>
  `<span class='foam-tag'>${content}</span>`;

export default markdownItFoamTags;

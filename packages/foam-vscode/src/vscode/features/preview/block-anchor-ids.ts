/*global markdownit:readonly*/

const INLINE_ANCHOR_RE = /\s\^([a-zA-Z0-9-]+)$/;
const FULL_LINE_ANCHOR_RE = /^\^([a-zA-Z0-9-]+)$/;
const TRAILING_OWN_LINE_ANCHOR_RE = /\n\^([a-zA-Z0-9-]+)$/;

function insertAnchor(
  state: any,
  tokens: any[],
  idx: number,
  blockId: string
): void {
  const anchor = new state.Token('html_block', '', 0);
  anchor.content = `<a id="__${blockId}" aria-hidden="true"></a>\n`;
  tokens.splice(idx, 0, anchor);
}

function findMatchingOpen(
  tokens: any[],
  startIdx: number,
  openType: string,
  closeType: string
): number {
  let depth = 0;
  for (let j = startIdx; j >= 0; j--) {
    if (tokens[j].type === closeType) {
      depth++;
    } else if (tokens[j].type === openType) {
      if (depth === 0) {
        return j;
      }
      depth--;
    }
  }
  return -1;
}

/**
 * markdown-it plugin for `^blockid` markers, at the end of a block's line or
 * on the line after the block: removes the marker from the rendered text and
 * gives the block the id `__blockid`, on its opening tag or on an `<a>`
 * inserted just before it.
 */
export const markdownItBlockAnchorIds = (md: markdownit) => {
  md.core.ruler.push('block-anchor-ids', state => {
    const tokens = state.tokens;

    for (let i = tokens.length - 1; i >= 1; i--) {
      const token = tokens[i];
      if (token.type !== 'inline') {
        continue;
      }

      if (FULL_LINE_ANCHOR_RE.test(token.content)) {
        continue;
      }

      if (TRAILING_OWN_LINE_ANCHOR_RE.test(token.content)) {
        continue;
      }

      const match = token.content.match(INLINE_ANCHOR_RE);
      if (!match) {
        continue;
      }

      const blockId = match[1];
      let openToken = tokens[i - 1];

      if (!openToken || openToken.nesting !== 1) {
        continue;
      }

      // markdown-it emits no `<p>` for a hidden paragraph (in a tight list),
      // so an attribute set on it is lost.
      if (openToken.hidden) {
        let found = false;
        for (let j = i - 2; j >= 0; j--) {
          if (tokens[j].nesting === 1 && !tokens[j].hidden) {
            openToken = tokens[j];
            found = true;
            break;
          }
        }
        if (!found) {
          continue;
        }
      }

      if (openToken.type === 'heading_open') {
        // VS Code's preview sets a heading's `id` to its slug when rendering.
        insertAnchor(state, tokens, i - 1, blockId);
      } else {
        openToken.attrSet('id', `__${blockId}`);
      }

      if (token.children) {
        for (let k = token.children.length - 1; k >= 0; k--) {
          const child = token.children[k];
          if (child.type === 'text') {
            const stripped = child.content.replace(INLINE_ANCHOR_RE, '');
            if (stripped !== child.content) {
              child.content = stripped;
              token.content = token.content.replace(INLINE_ANCHOR_RE, '');
              break;
            }
          }
        }
      }
    }

    for (let i = tokens.length - 1; i >= 2; i--) {
      const token = tokens[i];
      if (token.type !== 'inline') {
        continue;
      }
      const idMatch = token.content.match(FULL_LINE_ANCHOR_RE);
      if (!idMatch) {
        continue;
      }
      if (tokens[i - 1]?.type !== 'paragraph_open') {
        continue;
      }
      if (tokens[i + 1]?.type !== 'paragraph_close') {
        continue;
      }

      const prevToken = tokens[i - 2];
      const paraStart = tokens[i - 1].map?.[0];
      let anchorBeforeIdx = -1;

      if (prevToken?.type === 'fence') {
        const fenceEnd = prevToken.map?.[1];
        if (
          fenceEnd !== undefined &&
          paraStart !== undefined &&
          paraStart > fenceEnd + 1
        ) {
          continue;
        }
        anchorBeforeIdx = i - 2;
      } else if (prevToken?.type === 'table_close') {
        const tableOpenIdx = findMatchingOpen(
          tokens,
          i - 3,
          'table_open',
          'table_close'
        );
        if (tableOpenIdx === -1) {
          continue;
        }
        const tableEnd = tokens[tableOpenIdx].map?.[1];
        if (
          tableEnd !== undefined &&
          paraStart !== undefined &&
          paraStart > tableEnd + 1
        ) {
          continue;
        }
        anchorBeforeIdx = tableOpenIdx;
      } else if (prevToken?.type === 'blockquote_close') {
        const bqOpenIdx = findMatchingOpen(
          tokens,
          i - 3,
          'blockquote_open',
          'blockquote_close'
        );
        if (bqOpenIdx === -1) {
          continue;
        }
        const bqEnd = tokens[bqOpenIdx].map?.[1];
        if (
          bqEnd !== undefined &&
          paraStart !== undefined &&
          paraStart > bqEnd + 1
        ) {
          continue;
        }
        anchorBeforeIdx = bqOpenIdx;
      }

      if (anchorBeforeIdx === -1) {
        continue;
      }

      const blockId = idMatch[1];
      insertAnchor(state, tokens, anchorBeforeIdx, blockId);
      tokens.splice(i, 3);
      i -= 2;
    }

    for (let i = tokens.length - 1; i >= 1; i--) {
      const token = tokens[i];
      if (token.type !== 'inline') {
        continue;
      }

      // markdown-it parses a `^id` line right after a table as a table row.
      const tableIdMatch = token.content.match(FULL_LINE_ANCHOR_RE);
      if (tableIdMatch && tokens[i - 1]?.type === 'td_open') {
        const blockId = tableIdMatch[1];

        const trOpenIdx = findMatchingOpen(
          tokens,
          i - 1,
          'tr_open',
          'tr_close'
        );
        if (trOpenIdx === -1) {
          continue;
        }

        let trCloseIdx = -1;
        for (let j = i + 1; j < tokens.length; j++) {
          if (tokens[j].type === 'tr_close') {
            trCloseIdx = j;
            break;
          }
        }
        if (trCloseIdx === -1) {
          continue;
        }

        const tableOpenIdx = findMatchingOpen(
          tokens,
          trOpenIdx - 1,
          'table_open',
          'table_close'
        );
        if (tableOpenIdx === -1) {
          continue;
        }

        tokens.splice(trOpenIdx, trCloseIdx - trOpenIdx + 1);
        insertAnchor(state, tokens, tableOpenIdx, blockId);
        i = trOpenIdx - 1;
        continue;
      }

      // A `^id` line right after a list or blockquote is a lazy continuation
      // line (CommonMark), so markdown-it puts it in the last paragraph.
      const ownLineMatch = token.content.match(TRAILING_OWN_LINE_ANCHOR_RE);
      if (ownLineMatch) {
        const blockId = ownLineMatch[1];

        let containerOpenIdx = -1;
        let containerType = '';
        let depth = 0;
        for (let j = i - 1; j >= 0; j--) {
          const t = tokens[j];
          if (
            t.type === 'blockquote_close' ||
            t.type === 'bullet_list_close' ||
            t.type === 'ordered_list_close'
          ) {
            depth++;
          } else if (
            t.type === 'blockquote_open' ||
            t.type === 'bullet_list_open' ||
            t.type === 'ordered_list_open'
          ) {
            if (depth === 0) {
              containerOpenIdx = j;
              containerType = t.type;
              break;
            }
            depth--;
          }
        }
        if (containerOpenIdx === -1) {
          continue;
        }

        if (containerType !== 'blockquote_open') {
          const listCloseType =
            containerType === 'bullet_list_open'
              ? 'bullet_list_close'
              : 'ordered_list_close';
          let listCloseIdx = -1;
          for (let j = i + 1; j < tokens.length; j++) {
            if (tokens[j].type === listCloseType) {
              listCloseIdx = j;
              break;
            }
          }
          if (listCloseIdx === -1) {
            continue;
          }
        }

        tokens[containerOpenIdx].attrSet('id', `__${blockId}`);

        token.content = token.content.replace(TRAILING_OWN_LINE_ANCHOR_RE, '');
        if (token.children) {
          for (let k = token.children.length - 1; k >= 0; k--) {
            const child = token.children[k];
            if (child.type === 'text') {
              const stripped = child.content.replace(
                TRAILING_OWN_LINE_ANCHOR_RE,
                ''
              );
              if (stripped !== child.content) {
                child.content = stripped;
                break;
              }
              if (
                /^\^[a-zA-Z0-9-]+$/.test(child.content) &&
                k > 0 &&
                (token.children[k - 1].type === 'softbreak' ||
                  token.children[k - 1].type === 'hardbreak')
              ) {
                token.children.splice(k - 1, 2);
                break;
              }
            }
          }
        }
      }
    }
  });

  return md;
};

export default markdownItBlockAnchorIds;

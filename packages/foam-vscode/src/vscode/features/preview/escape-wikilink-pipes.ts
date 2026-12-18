/*global markdownit:readonly*/

export const PIPE_PLACEHOLDER = '\uF8FF';

const WIKILINK_WITH_PIPE_REGEX = /!?\[\[[^\]|]*(?:\|[^\]|]*)+\]\]/g;

function encodePipesInWikilinks(text: string): string {
  if (!text.includes('|')) {
    return text;
  }
  return text.replace(WIKILINK_WITH_PIPE_REGEX, match =>
    match.replace(/\|/g, PIPE_PLACEHOLDER)
  );
}

function decodePipesInWikilinks(text: string): string {
  if (!text.includes(PIPE_PLACEHOLDER)) {
    return text;
  }
  return text.split(PIPE_PLACEHOLDER).join('|');
}

export const escapeWikilinkPipes = (md: markdownit) => {
  // markdown-it's table rule splits cells on every `|`, including one inside
  // a wikilink.
  md.core.ruler.before('block', 'foam_encode_wikilink_pipes', state => {
    state.src = encodePipesInWikilinks(state.src);
    return false;
  });

  md.core.ruler.after('block', 'foam_decode_wikilink_pipes', state => {
    for (const token of state.tokens) {
      if (token.type === 'inline' && token.content) {
        token.content = decodePipesInWikilinks(token.content);
      }
    }
    return false;
  });

  return md;
};

export default escapeWikilinkPipes;

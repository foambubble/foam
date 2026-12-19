import MarkdownIt from 'markdown-it';
import {
  default as markdownItWikilinkEmbed,
  WIKILINK_EMBED_REGEX,
  WIKILINK_EMBED_REGEX_GROUPS,
  retrieveNoteConfig,
  parseImageParameters,
  generateImageStyles,
  extractBlockContent,
  withLinksRelativeToWorkspaceRoot,
} from './wikilink-embed';
import {
  FoamWorkspace,
  SourceReader,
  URI,
  createMarkdownParser,
  createRenderContext,
} from '@foam/core';
import {
  createTestNote,
  createTestWorkspace,
  getRandomURI,
} from '../../../test/test-utils';

describe('Wikilink Note Embedding', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Wikilink Parsing', () => {
    it('should match a wikilink item including a modifier and wikilink', () => {
      // no configuration
      expect('![[note-a]]').toMatch(WIKILINK_EMBED_REGEX);

      // one of the configurations
      expect('full![[note-a]]').toMatch(WIKILINK_EMBED_REGEX);
      expect('content![[note-a]]').toMatch(WIKILINK_EMBED_REGEX);
      expect('inline![[note-a]]').toMatch(WIKILINK_EMBED_REGEX);
      expect('card![[note-a]]').toMatch(WIKILINK_EMBED_REGEX);

      // any combination of configurations
      expect('full-inline![[note-a]]').toMatch(WIKILINK_EMBED_REGEX);
      expect('full-card![[note-a]]').toMatch(WIKILINK_EMBED_REGEX);
      expect('content-inline![[note-a]]').toMatch(WIKILINK_EMBED_REGEX);
      expect('content-card![[note-a]]').toMatch(WIKILINK_EMBED_REGEX);
    });

    it('should only match the wikilink if there are unrecognized keywords', () => {
      const match1 = 'random-word![[note-a]]'.match(WIKILINK_EMBED_REGEX)!;
      expect(match1[0]).toEqual('![[note-a]]');
      expect(match1[1]).toEqual('![[note-a]]');

      const match2 = 'foo![[note-a#section 1]]'.match(WIKILINK_EMBED_REGEX)!;
      expect(match2[0]).toEqual('![[note-a#section 1]]');
      expect(match2[1]).toEqual('![[note-a#section 1]]');
    });

    it('should group the wikilink into modifier and wikilink', () => {
      const match1 = 'content![[note-a]]'.match(WIKILINK_EMBED_REGEX_GROUPS)!;
      expect(match1[0]).toEqual('content![[note-a]]');
      expect(match1[1]).toEqual('content');
      expect(match1[2]).toEqual('note-a');

      const match2 = 'full-inline![[note-a#section 1]]'.match(
        WIKILINK_EMBED_REGEX_GROUPS
      )!;
      expect(match2[0]).toEqual('full-inline![[note-a#section 1]]');
      expect(match2[1]).toEqual('full-inline');
      expect(match2[2]).toEqual('note-a#section 1');

      const match3 = '![[note-a#section 1]]'.match(
        WIKILINK_EMBED_REGEX_GROUPS
      )!;
      expect(match3[0]).toEqual('![[note-a#section 1]]');
      expect(match3[1]).toEqual(undefined);
      expect(match3[2]).toEqual('note-a#section 1');
    });
  });

  describe('Image Parameter Parsing', () => {
    it('should parse wikilinks with image sizing parameters', () => {
      // Width only
      const match1 = '![[image.png|300]]'.match(WIKILINK_EMBED_REGEX_GROUPS)!;
      expect(match1[0]).toEqual('![[image.png|300]]');
      expect(match1[1]).toEqual(undefined); // no modifier
      expect(match1[2]).toEqual('image.png');
      expect(match1[3]).toEqual('|300');

      // Width and height
      const match2 = '![[image.png|300x200]]'.match(
        WIKILINK_EMBED_REGEX_GROUPS
      )!;
      expect(match2[0]).toEqual('![[image.png|300x200]]');
      expect(match2[1]).toEqual(undefined);
      expect(match2[2]).toEqual('image.png');
      expect(match2[3]).toEqual('|300x200');

      // Percentage width
      const match3 = '![[image.png|50%]]'.match(WIKILINK_EMBED_REGEX_GROUPS)!;
      expect(match3[0]).toEqual('![[image.png|50%]]');
      expect(match3[1]).toEqual(undefined);
      expect(match3[2]).toEqual('image.png');
      expect(match3[3]).toEqual('|50%');
    });

    it('should parse wikilinks with modifiers and image parameters', () => {
      const match = 'content![[image.png|300]]'.match(
        WIKILINK_EMBED_REGEX_GROUPS
      )!;
      expect(match[0]).toEqual('content![[image.png|300]]');
      expect(match[1]).toEqual('content');
      expect(match[2]).toEqual('image.png');
      expect(match[3]).toEqual('|300');
    });

    it('should parse wikilinks with multiple parameters', () => {
      const match = '![[image.png|300|center]]'.match(
        WIKILINK_EMBED_REGEX_GROUPS
      )!;
      expect(match[0]).toEqual('![[image.png|300|center]]');
      expect(match[1]).toEqual(undefined);
      expect(match[2]).toEqual('image.png');
      expect(match[3]).toEqual('|300|center');
    });

    it('should handle wikilinks without parameters (backward compatibility)', () => {
      const match = '![[image.png]]'.match(WIKILINK_EMBED_REGEX_GROUPS)!;
      expect(match[0]).toEqual('![[image.png]]');
      expect(match[1]).toEqual(undefined);
      expect(match[2]).toEqual('image.png');
      expect(match[3]).toEqual(undefined);
    });

    it('should parse complex filenames with parameters', () => {
      const match = '![[folder/image-file.png|400px]]'.match(
        WIKILINK_EMBED_REGEX_GROUPS
      )!;
      expect(match[0]).toEqual('![[folder/image-file.png|400px]]');
      expect(match[1]).toEqual(undefined);
      expect(match[2]).toEqual('folder/image-file.png');
      expect(match[3]).toEqual('|400px');
    });
  });

  describe('parseImageParameters Function', () => {
    it('should parse width-only parameters', () => {
      const result = parseImageParameters('image.png', '|300');
      expect(result).toEqual({
        filename: 'image.png',
        width: '300',
      });
    });

    it('should parse width x height parameters', () => {
      const result = parseImageParameters('image.png', '|300x200');
      expect(result).toEqual({
        filename: 'image.png',
        width: '300',
        height: '200',
      });
    });

    it('should parse percentage widths', () => {
      const result = parseImageParameters('image.png', '|50%');
      expect(result).toEqual({
        filename: 'image.png',
        width: '50%',
      });
    });

    it('should parse width with units', () => {
      const result = parseImageParameters('image.png', '|400px');
      expect(result).toEqual({
        filename: 'image.png',
        width: '400px',
      });
    });

    it('should parse width and alignment', () => {
      const result = parseImageParameters('image.png', '|300|center');
      expect(result).toEqual({
        filename: 'image.png',
        width: '300',
        align: 'center',
      });
    });

    it('should parse width, alignment, and alt text', () => {
      const result = parseImageParameters(
        'image.png',
        '|300|left|My image description'
      );
      expect(result).toEqual({
        filename: 'image.png',
        width: '300',
        align: 'left',
        alt: 'My image description',
      });
    });

    it('should parse width and alt text (no alignment)', () => {
      const result = parseImageParameters(
        'image.png',
        '|300|My image description'
      );
      expect(result).toEqual({
        filename: 'image.png',
        width: '300',
        alt: 'My image description',
      });
    });

    it('should handle no parameters', () => {
      const result = parseImageParameters('image.png');
      expect(result).toEqual({
        filename: 'image.png',
      });
    });

    it('should handle empty parameters string', () => {
      const result = parseImageParameters('image.png', '');
      expect(result).toEqual({
        filename: 'image.png',
      });
    });

    it('should handle malformed parameters gracefully', () => {
      const result = parseImageParameters('image.png', '|');
      expect(result).toEqual({
        filename: 'image.png',
      });
    });

    it('should parse complex width x height with units', () => {
      const result = parseImageParameters('image.png', '|400px x 300px');
      expect(result).toEqual({
        filename: 'image.png',
        width: '400px',
        height: '300px',
      });
    });

    it('should handle right alignment', () => {
      const result = parseImageParameters('image.png', '|300|right');
      expect(result).toEqual({
        filename: 'image.png',
        width: '300',
        align: 'right',
      });
    });

    it('should handle alt text with pipes', () => {
      const result = parseImageParameters(
        'image.png',
        '|300|center|Alt text with | pipes'
      );
      expect(result).toEqual({
        filename: 'image.png',
        width: '300',
        align: 'center',
        alt: 'Alt text with | pipes',
      });
    });
  });

  describe('generateImageStyles Function', () => {
    const mockMd = {
      normalizeLink: (path: string) => path,
    } as any;

    it('should generate basic image HTML without parameters', () => {
      const params = { filename: 'image.png' };
      const result = generateImageStyles(params, mockMd);
      expect(result).toEqual('<img src="image.png" alt="">');
    });

    it('should generate image with width only', () => {
      const params = { filename: 'image.png', width: '300' };
      const result = generateImageStyles(params, mockMd);
      expect(result).toEqual(
        '<img src="image.png" style="width: 300px; height: auto" alt="">'
      );
    });

    it('should generate image with width and height', () => {
      const params = { filename: 'image.png', width: '300', height: '200' };
      const result = generateImageStyles(params, mockMd);
      expect(result).toEqual(
        '<img src="image.png" style="width: 300px; height: 200px" alt="">'
      );
    });

    it('should generate image with percentage width', () => {
      const params = { filename: 'image.png', width: '50%' };
      const result = generateImageStyles(params, mockMd);
      expect(result).toEqual(
        '<img src="image.png" style="width: 50%; height: auto" alt="">'
      );
    });

    it('should generate image with width and units preserved', () => {
      const params = { filename: 'image.png', width: '400px' };
      const result = generateImageStyles(params, mockMd);
      expect(result).toEqual(
        '<img src="image.png" style="width: 400px; height: auto" alt="">'
      );
    });

    it('should generate image with center alignment', () => {
      const params = {
        filename: 'image.png',
        width: '300',
        align: 'center' as const,
      };
      const result = generateImageStyles(params, mockMd);
      expect(result).toEqual(
        '<div style="text-align: center;"><img src="image.png" style="width: 300px; height: auto" alt=""></div>'
      );
    });

    it('should generate image with left alignment', () => {
      const params = {
        filename: 'image.png',
        width: '300',
        align: 'left' as const,
      };
      const result = generateImageStyles(params, mockMd);
      expect(result).toEqual(
        '<div style="text-align: left;"><img src="image.png" style="width: 300px; height: auto" alt=""></div>'
      );
    });

    it('should generate image with right alignment', () => {
      const params = {
        filename: 'image.png',
        width: '300',
        align: 'right' as const,
      };
      const result = generateImageStyles(params, mockMd);
      expect(result).toEqual(
        '<div style="text-align: right;"><img src="image.png" style="width: 300px; height: auto" alt=""></div>'
      );
    });

    it('should generate image with alt text', () => {
      const params = {
        filename: 'image.png',
        width: '300',
        alt: 'My image description',
      };
      const result = generateImageStyles(params, mockMd);
      expect(result).toEqual(
        '<img src="image.png" style="width: 300px; height: auto" alt="My image description">'
      );
    });

    it('should escape HTML in alt text', () => {
      const params = {
        filename: 'image.png',
        alt: 'Image with <script>alert("xss")</script>',
      };
      const result = generateImageStyles(params, mockMd);
      expect(result).toEqual(
        '<img src="image.png" alt="Image with &lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;">'
      );
    });

    it('should generate image with width, alignment, and alt text', () => {
      const params = {
        filename: 'image.png',
        width: '300',
        align: 'center' as const,
        alt: 'Centered image',
      };
      const result = generateImageStyles(params, mockMd);
      expect(result).toEqual(
        '<div style="text-align: center;"><img src="image.png" style="width: 300px; height: auto" alt="Centered image"></div>'
      );
    });

    it('should handle em units', () => {
      const params = { filename: 'image.png', width: '20em' };
      const result = generateImageStyles(params, mockMd);
      expect(result).toEqual(
        '<img src="image.png" style="width: 20em; height: auto" alt="">'
      );
    });

    it('should handle decimal values', () => {
      const params = { filename: 'image.png', width: '300.5' };
      const result = generateImageStyles(params, mockMd);
      expect(result).toEqual(
        '<img src="image.png" style="width: 300.5px; height: auto" alt="">'
      );
    });

    // Size parameters are written into a `style="..."` attribute, so a value
    // carrying a quote can break out of the attribute and inject an event
    // handler. Only values that look like a CSS dimension are emitted.
    it('should drop a width that breaks out of the style attribute', () => {
      const params = { filename: 'image.png', width: '100" onload="alert(1)' };
      const result = generateImageStyles(params, mockMd);
      expect(result).not.toContain('onload');
      expect(result).toEqual('<img src="image.png" alt="">');
    });

    it('should drop a height that breaks out of the style attribute', () => {
      const params = {
        filename: 'image.png',
        width: '300',
        height: '100" onload="alert(1)',
      };
      const result = generateImageStyles(params, mockMd);
      expect(result).not.toContain('onload');
      expect(result).toEqual(
        '<img src="image.png" style="width: 300px; height: auto" alt="">'
      );
    });

    it('should drop a width carrying extra css declarations', () => {
      const params = {
        filename: 'image.png',
        width: '10px; background: url(http://evil.test)',
      };
      const result = generateImageStyles(params, mockMd);
      expect(result).not.toContain('evil.test');
      expect(result).toEqual('<img src="image.png" alt="">');
    });

    it('should drop a non-dimension width keyword', () => {
      const params = { filename: 'image.png', width: 'auto' };
      const result = generateImageStyles(params, mockMd);
      expect(result).toEqual('<img src="image.png" alt="">');
    });
  });

  describe('extractBlockContent', () => {
    const parser = createMarkdownParser([]);

    it('should return section content for a plain-text heading block', () => {
      const noteText = `# My Heading ^blockid\n\nBody content.\n`;
      const note = parser.parse(getRandomURI(), noteText);
      const block = note.blocks.find(b => b.id === 'blockid');
      expect(block).toBeDefined();
      const result = extractBlockContent(noteText, note, block!);
      expect(result).toContain('My Heading');
      expect(result).toContain('Body content');
      expect(result).not.toContain('^blockid');
    });

    it('should return section content for a heading with inline formatting (e.g. **bold**)', () => {
      // Before the fix, `headingLabel` was derived from raw text as `**Bold Title**`,
      // which did not match the AST-parsed section label `Bold Title`, causing
      // Resource.findSection to return null and falling back to the heading line only.
      const noteText = `## **Bold Title** ^blockid\n\nBody content.\n`;
      const note = parser.parse(getRandomURI(), noteText);
      const block = note.blocks.find(b => b.id === 'blockid');
      expect(block).toBeDefined();
      const result = extractBlockContent(noteText, note, block!);
      expect(result).toContain('**Bold Title**');
      expect(result).toContain('Body content');
      expect(result).not.toContain('^blockid');
    });

    it('should return only the heading line when the section is not found', () => {
      // Block type heading but no matching section (degenerate case)
      const noteText = `# Standalone Heading ^blockid\n`;
      const note = parser.parse(getRandomURI(), noteText);
      const block = note.blocks.find(b => b.id === 'blockid');
      expect(block).toBeDefined();
      const result = extractBlockContent(noteText, note, block!);
      expect(result).toContain('Standalone Heading');
      expect(result).not.toContain('^blockid');
    });

    it('should strip the ^id marker for a paragraph block', () => {
      const noteText = `A simple paragraph. ^blockid\n`;
      const note = parser.parse(getRandomURI(), noteText);
      const block = note.blocks.find(b => b.id === 'blockid');
      expect(block).toBeDefined();
      const result = extractBlockContent(noteText, note, block!);
      expect(result).toContain('A simple paragraph.');
      expect(result).not.toContain('^blockid');
    });
  });

  describe('Config Parsing', () => {
    it('should use preview.embedNoteType if an explicit modifier is not passed in', () => {
      const { noteScope, noteStyle } = retrieveNoteConfig(
        undefined,
        () => 'full-card'
      );
      expect(noteScope).toEqual('full');
      expect(noteStyle).toEqual('card');
    });

    it('should use explicit modifier over user settings if passed in', () => {
      const getDefault = () => 'full-inline';

      let { noteScope, noteStyle } = retrieveNoteConfig(
        'content-card',
        getDefault
      );
      expect(noteScope).toEqual('content');
      expect(noteStyle).toEqual('card');

      ({ noteScope, noteStyle } = retrieveNoteConfig('content', getDefault));
      expect(noteScope).toEqual('content');
      expect(noteStyle).toEqual('inline');

      ({ noteScope, noteStyle } = retrieveNoteConfig('card', getDefault));
      expect(noteScope).toEqual('full');
      expect(noteStyle).toEqual('card');
    });
  });

  describe('withLinksRelativeToWorkspaceRoot — fragment preservation', () => {
    const parser = createMarkdownParser();

    function makeWs() {
      const noteA = createTestNote({
        uri: '/ws/notes/alpha.md',
        title: 'Alpha',
        sections: ['Question'],
      });
      const noteB = createTestNote({
        uri: '/ws/notes/beta.md',
        title: 'Beta',
      });
      return createTestWorkspace().set(noteA).set(noteB);
    }

    it('preserves a section fragment on a rewritten wikilink', () => {
      const ws = makeWs();
      const noteUri = ws.list()[0].uri;
      const text = 'See [[beta#Section]] for context.\n';
      const out = withLinksRelativeToWorkspaceRoot(noteUri, text, parser, ws);
      // The bare slug `beta` becomes the absolute path; the `#Section`
      // fragment must survive.
      expect(out).toContain('/ws/notes/beta.md#Section');
      expect(out).not.toMatch(/\[\[beta\]\]/);
    });

    it('preserves a block anchor fragment on a rewritten wikilink', () => {
      const ws = makeWs();
      const noteUri = ws.list()[0].uri;
      const text = 'See [[beta#^block1]] anchor.\n';
      const out = withLinksRelativeToWorkspaceRoot(noteUri, text, parser, ws);
      expect(out).toContain('/ws/notes/beta.md#^block1');
    });

    it('leaves links without a fragment unchanged in shape', () => {
      const ws = makeWs();
      const noteUri = ws.list()[0].uri;
      const text = 'See [[beta]].\n';
      const out = withLinksRelativeToWorkspaceRoot(noteUri, text, parser, ws);
      expect(out).toContain('/ws/notes/beta.md');
      expect(out).not.toContain('#');
    });
  });

  // Renders `input` through the embed plugin, with `source` as the text of
  // `Child.md`. The default embed type is content-inline; an explicit
  // modifier in `input` (e.g. `full-inline![[Child]]`) overrides it.
  function renderChildEmbed(
    source: string,
    input: string,
    readSource: SourceReader = () => source
  ): string {
    const uri = URI.file('/notes/Child.md');
    const parser = createMarkdownParser();
    const ws = new FoamWorkspace([URI.file('/notes')]).set(
      parser.parse(uri, source)
    );
    const md = markdownItWikilinkEmbed(MarkdownIt({ html: true }), ws, parser, {
      renderContext: createRenderContext(),
      readSource,
      getEmbedNoteType: () => 'content-inline',
    });
    return md.render(input);
  }

  describe('an embedded note whose text is not read yet', () => {
    const notReadYet = () => undefined;

    it('shows a loading placeholder in the card', () => {
      const html = renderChildEmbed(
        '# Child\n\nBody',
        'full-card![[Child]]',
        notReadYet
      );
      expect(html).toContain('embed-container-note');
      expect(html).toContain('foam-embed-loading');
      expect(html).toContain('Loading…');
      expect(html).not.toContain('Body');
    });

    it('shows a loading placeholder inline', () => {
      const html = renderChildEmbed(
        '# Child\n\nBody',
        'full-inline![[Child]]',
        notReadYet
      );
      expect(html).not.toContain('embed-container-note');
      expect(html).toContain('Loading…');
    });

    it('embeds as nothing once the read has failed', () => {
      const html = renderChildEmbed(
        '# Child\n\nBody',
        'Before\n\nfull-card![[Child]]',
        () => null
      );
      expect(html).toContain('Before');
      expect(html).not.toContain('embed-container-note');
      expect(html).not.toContain('Loading…');
    });
  });

  describe('frontmatter in embedded notes', () => {
    it('is hidden when embedding the whole note', () => {
      for (const type of ['full-inline', 'full-card']) {
        const html = renderChildEmbed(
          '---\naliases: [example]\n---\n# Title\n\nBody',
          `${type}![[Child]]`
        );
        expect(html).toContain('<h1>Title</h1>');
        expect(html).toContain('Body');
        expect(html).not.toContain('<hr');
        expect(html).not.toContain('aliases');
      }
    });

    it('keeps an indented code block at the start of the note', () => {
      const html = renderChildEmbed(
        '    code line\n\nText',
        'full-inline![[Child]]'
      );
      expect(html).toContain('<pre><code>code line');
    });

    it('is hidden when the section fragment does not resolve', () => {
      const html = renderChildEmbed(
        '---\nid: 1\n---\n# Title\n\nBody',
        'full-inline![[Child#Missing]]'
      );
      expect(html).toContain('Body');
      expect(html).not.toContain('<hr');
      expect(html).not.toContain('id: 1');
    });

    it('is hidden when the block fragment does not resolve', () => {
      const html = renderChildEmbed(
        '---\nid: 1\n---\n# Title\n\nBody',
        'full-inline![[Child#^deleted]]'
      );
      expect(html).toContain('Body');
      expect(html).not.toContain('<hr');
      expect(html).not.toContain('id: 1');
    });

    it('is hidden in content mode when the note has no title', () => {
      const html = renderChildEmbed('---\nid: 1\n---\nBody', '![[Child]]');
      expect(html).toContain('<p>Body</p>');
      expect(html).not.toContain('<hr');
      expect(html).not.toContain('id: 1');
    });

    it('does not shift section and block ranges', () => {
      const source =
        '---\nid: 1\n---\n# Title\n\nIntro\n\n## Section\n\nSelected ^sel\n\n## Other\n\nTail';
      for (const input of [
        'full-inline![[Child#Section]]',
        'full-inline![[Child#^sel]]',
      ]) {
        const html = renderChildEmbed(source, input);
        expect(html).toContain('Selected');
        expect(html).not.toContain('Intro');
        expect(html).not.toContain('Tail');
      }
    });
  });

  describe('content mode keeps everything but the title', () => {
    it('keeps the sections that follow the title', () => {
      const html = renderChildEmbed(
        '# Title\n\nFirst\n\n# Second\n\nLast',
        '![[Child]]'
      );
      expect(html).not.toContain('Title');
      expect(html).toContain('<p>First</p>');
      expect(html).toContain('<h1>Second</h1>');
      expect(html).toContain('<p>Last</p>');
    });

    it('keeps the first line of a note without headings', () => {
      const html = renderChildEmbed('First line\n\nSecond line', '![[Child]]');
      expect(html).toContain('<p>First line</p>');
      expect(html).toContain('<p>Second line</p>');
    });

    it('keeps the text before the first heading', () => {
      const html = renderChildEmbed(
        'First line\n\n## Later heading\n\nTail',
        '![[Child]]'
      );
      expect(html).toContain('<p>First line</p>');
      expect(html).toContain('<p>Tail</p>');
    });

    it('keeps an indented code block that follows the title', () => {
      const html = renderChildEmbed(
        '# Title\n\n    code line\n\nText',
        '![[Child]]'
      );
      expect(html).toContain('<pre><code>code line');
      expect(html).not.toContain('Title');
    });

    it('keeps a leading H2 when the note has no H1', () => {
      const html = renderChildEmbed('## Intro\n\nText', '![[Child]]');
      expect(html).toContain('<h2>Intro</h2>');
      expect(html).toContain('<p>Text</p>');
    });

    it('removes the H1 title when an H2 precedes it', () => {
      const html = renderChildEmbed(
        '## Intro\n\nText\n\n# Title\n\nBody',
        '![[Child]]'
      );
      expect(html).toContain('<h2>Intro</h2>');
      expect(html).toContain('<p>Text</p>');
      expect(html).toContain('<p>Body</p>');
      expect(html).not.toContain('Title');
    });

    it('keeps a thematic break that directly follows the title', () => {
      const html = renderChildEmbed(
        '# Title\n---\nText paragraph\n\n---\nFooter',
        '![[Child]]'
      );
      expect(html).not.toContain('Title');
      expect(html).toContain('<p>Text paragraph</p>');
      expect(html).toContain('<p>Footer</p>');
      expect(html.match(/<hr>/g)).toHaveLength(2);
    });

    it('removes a setext title together with its underline', () => {
      const html = renderChildEmbed('Title\n=====\n\nBody', '![[Child]]');
      expect(html).toContain('<p>Body</p>');
      expect(html).not.toContain('Title');
      expect(html).not.toContain('===');
      expect(html).not.toContain('<hr');
    });

    it('removes a setext section heading together with its underline', () => {
      const html = renderChildEmbed(
        '# Title\n\nSection\n-------\n\nBody\n\n# Tail',
        '![[Child#Section]]'
      );
      expect(html).toContain('<p>Body</p>');
      expect(html).not.toContain('Section');
      expect(html).not.toContain('<hr');
      expect(html).not.toContain('Tail');
    });
  });

  describe('content mode strips the title using the parsed sections', () => {
    it('removes the title when an HTML comment precedes it', () => {
      const html = renderChildEmbed(
        '<!-- note -->\n# Title\n\nBody',
        '![[Child]]'
      );
      expect(html).toContain('Body');
      expect(html).not.toContain('Title');
    });

    it('removes the title when a badge image precedes it', () => {
      const html = renderChildEmbed(
        '![Badge](badge.png)\n\n# Title\n\nBody',
        '![[Child]]'
      );
      expect(html).toContain('Body');
      expect(html).not.toContain('Title');
    });

    it('hides frontmatter the YAML parser rejects', () => {
      for (const frontmatter of [
        '---\ntags:\n\t- a\n---',
        '---\nid: 1\nid: 2\n---',
      ]) {
        const html = renderChildEmbed(
          `${frontmatter}\n# Title\n\nBody`,
          '![[Child]]'
        );
        expect(html).toContain('Body');
        expect(html).not.toContain('<hr');
        expect(html).not.toContain('tags');
        expect(html).not.toContain('id:');
        expect(html).not.toContain('Title');
      }
    });

    it('hides frontmatter that is not a YAML mapping', () => {
      for (const frontmatter of ['---\n- a\n---', '---\nordinary prose\n---']) {
        const html = renderChildEmbed(
          `${frontmatter}\n# Title\n\nBody`,
          '![[Child]]'
        );
        expect(html).toContain('Body');
        expect(html).not.toContain('<hr');
        expect(html).not.toContain('<li>');
        expect(html).not.toContain('ordinary prose');
        expect(html).not.toContain('Title');
      }
    });

    it('removes a section heading nested in a blockquote', () => {
      const html = renderChildEmbed(
        '> # Quoted heading\n> body text\n\n# Next\n\nTail',
        '![[Child#Quoted heading]]'
      );
      expect(html).toContain('body text');
      expect(html).not.toContain('Quoted heading');
      expect(html).not.toContain('Tail');
    });

    it('removes the title of a note that starts with a byte order mark', () => {
      const html = renderChildEmbed('﻿# Title\n\nBody', '![[Child]]');
      expect(html).toContain('Body');
      expect(html).not.toContain('Title');
    });
  });
});

import { generateLinkReferences } from './generate-link-references';
import { createTestNote, createTestWorkspace } from '../../test/test-utils';
import { Logger } from '../utils/log';
import { URI } from '../model/uri';
import { Position } from '../model/position';
import { Range } from '../model/range';
import { EOL } from 'os';
import { createMarkdownParser } from '../services/markdown-parser';
import { TextEdit } from '../services/text-edit';
import type { WikilinkDefinitionSetting } from '../config';

Logger.setLevel('error');

function textForNote(text: string): string {
  return text.split('\n').join(EOL);
}

describe('generateLinkReferences', () => {
  const parser = createMarkdownParser();

  interface TestCase {
    case: string;
    input: string;
    expected: string;
  }

  const testCases: TestCase[] = [
    {
      case: 'should add link references for wikilinks present in note',
      input: `
# Index
[[doc1]] [[doc2]] [[file-without-title]]
`,
      expected: `
# Index
[[doc1]] [[doc2]] [[file-without-title]]

[doc1]: doc1 "First"
[doc2]: doc2 "Second"
[file-without-title]: file-without-title "file-without-title"
`,
    },
    {
      case: '#1558 - should keep a blank line before link references',
      input: `
# Test

[[doc1]]

[[doc2]]



`,
      expected: `
# Test

[[doc1]]

[[doc2]]

[doc1]: doc1 "First"
[doc2]: doc2 "Second"
`,
    },
    {
      case: 'should remove obsolete link definitions',
      input: `
# Document
Some content here.
[doc1]: doc1 "First"
`,
      expected: `
# Document
Some content here.
`,
    },
    {
      case: 'should add and remove link definitions as needed',
      input: `
# First Document

Here's some [unrelated] content.

[unrelated]: http://unrelated.com 'This link should not be changed'

[[file-without-title]]

[doc2]: doc2 'Second Document'
`,
      expected: `
# First Document

Here's some [unrelated] content.

[unrelated]: http://unrelated.com 'This link should not be changed'

[[file-without-title]]

[file-without-title]: file-without-title "file-without-title"
`,
    },
    {
      case: 'should not change correct link references',
      input: `
# Third Document
All the link references are correct in this file.

[[doc1]]
[[doc2]]


[doc1]: doc1 "First"
[doc2]: doc2 "Second"
`,
      expected: `
# Third Document
All the link references are correct in this file.

[[doc1]]
[[doc2]]


[doc1]: doc1 "First"
[doc2]: doc2 "Second"
`,
    },
    {
      case: 'should put links with spaces in angel brackets',
      input: `
# Angel reference

[[Angel note]]
`,
      expected: `
# Angel reference

[[Angel note]]

[Angel note]: <Angel note> "Angel note"
`,
    },
    {
      case: 'should not remove explicitly entered link references',
      input: `
# File with explicit link references

A Bug [^footerlink]. Here is [Another link][linkreference]

[^footerlink]: https://foam.md/

[linkreference]: https://foam.md/
`,
      expected: `
# File with explicit link references

A Bug [^footerlink]. Here is [Another link][linkreference]

[^footerlink]: https://foam.md/

[linkreference]: https://foam.md/
`,
    },
    {
      case: 'should not change explicitly entered link references',
      input: `
# File with explicit link references

A Bug [^footerlink]. Here is [Another link][linkreference].
I also want a [[doc1]].

[^footerlink]: https://foam.md/

[linkreference]: https://foam.md/
`,
      expected: `
# File with explicit link references

A Bug [^footerlink]. Here is [Another link][linkreference].
I also want a [[doc1]].

[^footerlink]: https://foam.md/

[linkreference]: https://foam.md/

[doc1]: doc1 "First"
`,
    },
    {
      case: 'should handle empty file with no wikilinks and no definitions',
      input: `
# Empty Document

Just some text without any links.
`,
      expected: `
# Empty Document

Just some text without any links.
`,
    },
    {
      case: 'should handle wikilinks with aliases',
      input: `
# Document with aliases

[[doc1|Custom Alias]] and [[doc2|Another Alias]]
`,
      expected: `
# Document with aliases

[[doc1|Custom Alias]] and [[doc2|Another Alias]]

[doc1|Custom Alias]: doc1 "First"
[doc2|Another Alias]: doc2 "Second"
`,
    },
    {
      case: 'should generate only one definition for multiple references to the same link',
      input: `
# Multiple references

First mention: [[doc1]]
Second mention: [[doc1]]
Third mention: [[doc1]]
`,
      expected: `
# Multiple references

First mention: [[doc1]]
Second mention: [[doc1]]
Third mention: [[doc1]]

[doc1]: doc1 "First"
`,
    },
    {
      case: 'should handle link definitions in the middle of content',
      input: `
# Document

[[doc1]]

[doc1]: doc1 "First"

Some more content here.

[[doc2]]
`,
      expected: `
# Document

[[doc1]]

[doc1]: doc1 "First"

Some more content here.

[[doc2]]

[doc2]: doc2 "Second"
`,
    },
    {
      case: 'should handle orphaned wikilinks without corresponding notes',
      input: `
# Document with broken links

[[doc1]] [[nonexistent]] [[another-missing]]
`,
      expected: `
# Document with broken links

[[doc1]] [[nonexistent]] [[another-missing]]

[doc1]: doc1 "First"
`,
    },
    {
      case: 'should handle file with only blank lines at end',
      input: `

`,
      expected: `

`,
    },
    {
      case: 'should handle empty files',
      input: '',
      expected: '',
    },
    {
      case: 'should handle link definitions with different quote styles',
      input: `
# Mixed quotes

[[doc1]] [[doc2]]

[doc1]: doc1 'First'
[doc2]: doc2 "Second"
`,
      expected: `
# Mixed quotes

[[doc1]] [[doc2]]

[doc1]: doc1 'First'
[doc2]: doc2 "Second"
`,
    },
    {
      case: '#1601 - should append new link references to existing ones without blank lines',
      input: `
[[doc1]] [[doc2]]

[doc1]: doc1 "First"
`,
      expected: `
[[doc1]] [[doc2]]

[doc1]: doc1 "First"
[doc2]: doc2 "Second"
`,
    },
    {
      case: '#1622 - should not remove external hyperlink reference when it is referenced in the body',
      input: `
I link to an [interesting external topic][1] and an [[doc1]]

[1]: <http://test.com/my-interesting-but-long-external-topic-link> "Interesting Topic"
`,
      expected: `
I link to an [interesting external topic][1] and an [[doc1]]

[1]: <http://test.com/my-interesting-but-long-external-topic-link> "Interesting Topic"

[doc1]: doc1 "First"
`,
    },
    {
      case: '#1622 - should not remove orphan external hyperlink reference definition',
      input: `
# My Note

Some content here.

[1]: <http://test.com/my-interesting-but-long-external-topic-link> "Interesting Topic"
`,
      expected: `
# My Note

Some content here.

[1]: <http://test.com/my-interesting-but-long-external-topic-link> "Interesting Topic"
`,
    },
    {
      case: 'should remove multiple consecutive stale definitions without leaving blank lines',
      input: `
[[doc1]]

[stale1]: stale1 "Stale1"
[stale2]: stale2 "Stale2"
`,
      expected: `
[[doc1]]

[doc1]: doc1 "First"
`,
    },
    {
      case: 'should remove stale definition between two kept definitions without leaving a blank line',
      input: `
[[doc1]] [[doc2]]

[doc1]: doc1 "First"
[stale]: stale "Stale"
[doc2]: doc2 "Second"
`,
      expected: `
[[doc1]] [[doc2]]

[doc1]: doc1 "First"
[doc2]: doc2 "Second"
`,
    },
    {
      case: 'should add new definition with blank line when stale was the only existing definition',
      input: `
[[doc1]]

[stale]: stale "Stale"
`,
      expected: `
[[doc1]]

[doc1]: doc1 "First"
`,
    },
    {
      case: 'should append new definition without blank line when stale was first in a block with kept definitions after',
      input: `
[[doc1]] [[doc2]]

[stale]: stale "Stale"
[doc1]: doc1 "First"
`,
      expected: `
[[doc1]] [[doc2]]

[doc1]: doc1 "First"
[doc2]: doc2 "Second"
`,
    },
    {
      case: 'should replace a stale definition whose title is on the next line',
      input: `
[[doc1]]

[stale]: stale
  "Stale"
`,
      expected: `
[[doc1]]

[doc1]: doc1 "First"
`,
    },
    {
      case: '#1622 - should remove stale wikilink definition but preserve orphan external definition',
      input: `
# My Note

Some content here.

[doc2]: doc2 "Second"
[1]: <http://test.com/my-interesting-but-long-external-topic-link> "Interesting Topic"
`,
      expected: `
# My Note

Some content here.

[1]: <http://test.com/my-interesting-but-long-external-topic-link> "Interesting Topic"
`,
    },
  ];

  // Definitions Foam owns are held to the setting even when they are already
  // in the file (#1819), so these cases say which setting they run under
  const settingTestCases: (TestCase & {
    setting: 'withExtensions' | 'withoutExtensions' | 'none';
  })[] = [
    {
      case: 'should add the extension to an existing definition under withExtensions',
      setting: 'withExtensions',
      input: `
# Note

[[doc1]] [[doc2]]

[doc1]: doc1 "First"
[doc2]: doc2.md "Second"
`,
      expected: `
# Note

[[doc1]] [[doc2]]

[doc1]: doc1.md "First"
[doc2]: doc2.md "Second"
`,
    },
    {
      case: 'should drop the extension from an existing definition under withoutExtensions',
      setting: 'withoutExtensions',
      input: `
[[doc1]]

[doc1]: doc1.md "First"
`,
      expected: `
[[doc1]]

[doc1]: doc1 "First"
`,
    },
    {
      case: 'should correct one definition and append a missing one in the same pass',
      setting: 'withExtensions',
      input: `
[[doc1]] [[doc2]]

[doc1]: doc1 "First"
`,
      expected: `
[[doc1]] [[doc2]]

[doc1]: doc1.md "First"
[doc2]: doc2.md "Second"
`,
    },
    {
      case: 'should keep the title a corrected definition had, normalising its quoting and layout',
      setting: 'withExtensions',
      input: `
[[doc1]] [[doc2]] [[file-without-title]]

[doc1]: doc1
[doc2]: doc2 'Second'
[file-without-title]: file-without-title
  "file-without-title"
`,
      expected: `
[[doc1]] [[doc2]] [[file-without-title]]

[doc1]: doc1.md
[doc2]: doc2.md "Second"
[file-without-title]: file-without-title.md "file-without-title"
`,
    },
    {
      case: 'should escape double quotes in the title a corrected definition keeps',
      setting: 'withExtensions',
      input: `
[[doc1]]

[doc1]: doc1 'He said "hi"'
`,
      expected: `
[[doc1]]

[doc1]: doc1.md "He said &quot;hi&quot;"
`,
    },
    {
      case: 'should keep the angle brackets and the heading fragment of a corrected definition',
      setting: 'withExtensions',
      input: `
[[Angel note]] [[doc1#Section]]

[Angel note]: <Angel note> "Angel note"
[doc1#Section]: doc1#Section "First"
`,
      expected: `
[[Angel note]] [[doc1#Section]]

[Angel note]: <Angel note.md> "Angel note"
[doc1#Section]: doc1.md#Section "First"
`,
    },
    {
      case: 'should leave external, reference-link and footnote definitions alone under withExtensions',
      setting: 'withExtensions',
      input: `
A bug [^footerlink], [Another link][linkreference] and [a local one][localref].
I also want a [[doc1]].

[^footerlink]: https://foam.md/

[linkreference]: https://foam.md/
[localref]: doc1
[doc1]: doc1 "First"
`,
      expected: `
A bug [^footerlink], [Another link][linkreference] and [a local one][localref].
I also want a [[doc1]].

[^footerlink]: https://foam.md/

[linkreference]: https://foam.md/
[localref]: doc1
[doc1]: doc1.md "First"
`,
    },
    {
      case: 'should leave external, reference-link and footnote definitions alone under none',
      setting: 'none',
      input: `
A bug [^footerlink], [Another link][linkreference] and [a local one][localref].
I also want a [[doc1]].

[^footerlink]: https://foam.md/

[linkreference]: https://foam.md/
[localref]: doc1
[doc1]: doc1 "First"
`,
      expected: `
A bug [^footerlink], [Another link][linkreference] and [a local one][localref].
I also want a [[doc1]].

[^footerlink]: https://foam.md/

[linkreference]: https://foam.md/
[localref]: doc1
`,
    },
    {
      case: 'should leave an external definition alone under withExtensions when a wikilink shares its label',
      setting: 'withExtensions',
      input: `
[[doc1]]

[doc1]: https://example.com/doc1 "First"
`,
      expected: `
[[doc1]]

[doc1]: https://example.com/doc1 "First"
`,
    },
    {
      case: 'should leave a reference-link definition alone under withExtensions when a wikilink shares its label',
      setting: 'withExtensions',
      input: `
[[doc1]] and [text][doc1]

[doc1]: doc2.md "Second"
`,
      expected: `
[[doc1]] and [text][doc1]

[doc1]: doc2.md "Second"
`,
    },
    {
      case: 'should remove the definitions it owns under none, adding nothing in their place',
      setting: 'none',
      input: `
# Note

[[doc1]] [[doc2]]

[doc1]: doc1.md "First"
[doc2]: doc2 "Second"
`,
      expected: `
# Note

[[doc1]] [[doc2]]

`,
    },
    {
      case: 'should remove the legacy autogenerated block under none',
      setting: 'none',
      input: `
# Note

[[doc1]]

[//begin]: # "Autogenerated link references for markdown compatibility"
[doc1]: doc1 "First"
[//end]: # "Autogenerated link references"
`,
      expected: `
# Note

[[doc1]]

`,
    },
  ];

  const generateFor = (
    input: string,
    setting: WikilinkDefinitionSetting = 'withoutExtensions'
  ) => {
    const workspace = createTestWorkspace([URI.file('/')]);
    const workspaceNotes = [
      { uri: '/doc1.md', title: 'First' },
      { uri: '/doc2.md', title: 'Second' },
      { uri: '/file-without-title.md', title: 'file-without-title' },
      { uri: '/Angel note.md', title: 'Angel note' },
    ];
    workspaceNotes.forEach(note => {
      workspace.set(createTestNote({ uri: note.uri, title: note.title }));
    });

    const note = parser.parse(URI.file('/note.md'), textForNote(input));
    return generateLinkReferences(note, input, EOL, workspace, setting);
  };

  it.each(testCases)('$case', testCase => {
    const updated = TextEdit.apply(testCase.input, generateFor(testCase.input));

    expect(updated).toBe(textForNote(testCase.expected));
  });

  it.each(settingTestCases)('$case', testCase => {
    const updated = TextEdit.apply(
      testCase.input,
      generateFor(testCase.input, testCase.setting)
    );

    expect(updated).toBe(textForNote(testCase.expected));
  });

  it('reports nothing for a file it has already brought in line with the setting', () => {
    [
      ...testCases.map(t => ({ ...t, setting: 'withoutExtensions' as const })),
      ...settingTestCases,
    ].forEach(testCase => {
      const fixed = TextEdit.apply(
        testCase.input,
        generateFor(testCase.input, testCase.setting)
      );

      expect(generateFor(fixed, testCase.setting), testCase.case).toEqual([]);
    });
  });

  // A definition only records where Foam last pointed the wikilink, so when
  // the identifier is ambiguous the wikilink's own resolution wins
  it('rewrites the definition of an ambiguous wikilink to the note the wikilink resolves to by itself', () => {
    const workspace = createTestWorkspace([URI.file('/')]);
    workspace.set(createTestNote({ uri: '/a/foo.md', title: 'Foo in a' }));
    workspace.set(createTestNote({ uri: '/b/foo.md', title: 'Foo in b' }));
    const input = textForNote(`
[[foo]]

[foo]: b/foo.md "Foo in b"
`);
    const note = parser.parse(URI.file('/note.md'), input);
    const resolved = workspace.resolveLink(note, {
      ...note.links[0],
      definition: undefined,
    });

    const updated = TextEdit.apply(
      input,
      generateLinkReferences(note, input, EOL, workspace, 'withExtensions')
    );

    expect(updated).toBe(
      textForNote(`
[[foo]]

[foo]: a/foo.md "Foo in b"
`)
    );
    expect(resolved.path).toBe('/a/foo.md');
  });

  it('returns no edits at all when the setting is off', () => {
    const withLegacyBlock = `
# Note

[[doc1]]

[//begin]: # "Autogenerated link references for markdown compatibility"
[doc1]: doc1 "First"
[//end]: # "Autogenerated link references"
`;

    expect(generateFor(withLegacyBlock, 'off')).toEqual([]);
  });

  it('keeps author reference-style definitions whose label contains uppercase letters', () => {
    const workspace = createTestWorkspace([URI.file('/')]);
    const input = textForNote(`
See [My Note] and [docs][DOCS].

[My Note]: my-note.md "My Note"
[docs]: docs.md "Docs"
`);
    const note = parser.parse(URI.file('/note.md'), input);

    expect(
      generateLinkReferences(note, input, EOL, workspace, 'withoutExtensions')
    ).toEqual([]);
  });

  // VS Code refuses a set of edits with overlapping ranges, so the whole
  // update would fail
  it('returns edits that do not overlap', () => {
    [
      ...testCases.map(t => ({ ...t, setting: 'withoutExtensions' as const })),
      ...settingTestCases,
    ].forEach(testCase => {
      const sorted = [...generateFor(testCase.input, testCase.setting)].sort(
        (a, b) => Position.compareTo(a.range.start, b.range.start)
      );
      const overlapping = sorted
        .slice(1)
        .filter((edit, i) =>
          Position.isBefore(edit.range.start, sorted[i].range.end)
        )
        .map(edit => Range.toString(edit.range));

      expect(overlapping, testCase.case).toEqual([]);
    });
  });
});

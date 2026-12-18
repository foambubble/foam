import { describe, it } from 'node:test';
import { RuleTester } from 'oxlint/plugins-dev';
import plugin from './foam-plugin.mjs';

RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({
  languageOptions: { parserOptions: { lang: 'ts' } },
});

tester.run('no-dynamic-import', plugin.rules['no-dynamic-import'], {
  valid: [
    "import { startVitest } from 'vitest/node';",
    "const chai = require('chai');",
  ],
  invalid: [
    {
      code: "const { startVitest } = await import('vitest/node');",
      errors: [{ messageId: 'dynamicImport' }],
    },
    {
      code: "import('chai').then(chai => chai.use(plugin));",
      errors: [{ messageId: 'dynamicImport' }],
    },
  ],
});

tester.run('no-uri-file', plugin.rules['no-uri-file'], {
  valid: [
    "root.joinPath('inbox', 'note.md');",
    'fromVsCodeUri(document.uri);',
    "URI.parse('file:///a.md');",
    'upload.file();',
    "vscode.Uri.joinPath(folder, 'a.md');",
  ],
  invalid: [
    { code: "URI.file('/a.md');", errors: [{ messageId: 'uriFile' }] },
    { code: "Uri.file('/a.md');", errors: [{ messageId: 'uriFile' }] },
    {
      code: 'vscode.Uri.file(defaultName);',
      errors: [{ messageId: 'uriFile' }],
    },
  ],
});

tester.run('no-legacy-shim-files', plugin.rules['no-legacy-shim-files'], {
  valid: [],
  invalid: [
    {
      code: 'export const helper = () => 1;',
      errors: [{ messageId: 'shim' }],
    },
  ],
});

tester.run('no-module-mocks', plugin.rules['no-module-mocks'], {
  valid: [
    'const onDuplicate = vi.fn();',
    "const warn = vi.spyOn(Logger, 'warn');",
    "registry.mock('./datastore');",
    "import { vi as v } from 'other';\nv.mock('./datastore');",
  ],
  invalid: [
    {
      code: "vi.mock('./datastore');",
      errors: [{ messageId: 'moduleMock' }],
    },
    {
      code: "vi.doMock('./datastore');",
      errors: [{ messageId: 'moduleMock' }],
    },
    {
      code: "vitest.mock('./datastore');",
      errors: [{ messageId: 'moduleMock' }],
    },
    {
      code: "import { vi as v } from 'vitest';\nv.mock('./datastore');",
      errors: [{ messageId: 'moduleMock' }],
    },
  ],
});

tester.run('require-disable-reason', plugin.rules['require-disable-reason'], {
  valid: [
    '// eslint-disable-next-line no-console -- the CLI prints to stdout\nconsole.log(1);',
    'const re = /\\x00/; // eslint-disable-line no-control-regex -- file names cannot hold control characters',
    '/* oxlint-disable jest/no-disabled-tests -- needs the AI features */',
    '// eslint-enable no-console',
    '// a comment that mentions eslint-disable in passing',
    '/*global markdownit:readonly*/',
  ],
  invalid: [
    {
      code: '// eslint-disable-next-line no-console\nconsole.log(1);',
      errors: [{ messageId: 'reason', line: 1 }],
    },
    {
      code: 'const x = 1; // eslint-disable-line no-unused-vars',
      errors: [{ messageId: 'reason' }],
    },
    { code: '/* eslint-disable */', errors: [{ messageId: 'reason' }] },
    {
      code: '// oxlint-disable-next-line foam/no-dynamic-import --\nimport("x");',
      errors: [{ messageId: 'reason' }],
    },
  ],
});

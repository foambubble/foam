/**
 * Foam's own lint rules: the conventions in AGENTS.md that a check can hold.
 * Each message says what to do instead, so a reader never needs the prose.
 */

const noDynamicImport = {
  meta: {
    type: 'problem',
    docs: { description: 'Disallow `import()` expressions.' },
    messages: {
      dynamicImport:
        'Use a static import. For a late-bound mock, use a top-level vi.mock, dependency injection or an explicit hook.',
    },
    schema: [],
  },
  create(context) {
    return {
      ImportExpression(node) {
        context.report({ node, messageId: 'dynamicImport' });
      },
    };
  },
};

const isUriClass = node =>
  (node.type === 'Identifier' &&
    (node.name === 'URI' || node.name === 'Uri')) ||
  (node.type === 'MemberExpression' &&
    !node.computed &&
    node.property.name === 'Uri');

const noUriFile = {
  meta: {
    type: 'problem',
    docs: { description: 'Disallow building URIs from file system paths.' },
    messages: {
      uriFile:
        'A workspace may be virtual or in the browser, where file: is the wrong scheme. Take the URI from VS Code (fromVsCodeUri) or derive it from one (root.joinPath, root.forPath).',
    },
    schema: [],
  },
  create(context) {
    return {
      CallExpression(node) {
        const { callee } = node;
        if (
          callee.type === 'MemberExpression' &&
          !callee.computed &&
          callee.property.name === 'file' &&
          isUriClass(callee.object)
        ) {
          context.report({ node, messageId: 'uriFile' });
        }
      },
    };
  },
};

const noLegacyShimFiles = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow files in a directory kept only for a shim.',
    },
    messages: {
      shim: 'This directory only holds the shim that adds embeddings to Foam. Put platform-agnostic code in @foam/core and VS Code code in src/vscode.',
    },
    schema: [],
  },
  create(context) {
    return {
      Program(node) {
        context.report({ node, messageId: 'shim' });
      },
    };
  },
};

const VITEST_UTILS = new Set(['vi', 'vitest']);
const MODULE_MOCKS = new Set(['mock', 'doMock']);

const noModuleMocks = {
  meta: {
    type: 'problem',
    docs: { description: 'Disallow replacing a module with a mock.' },
    messages: {
      moduleMock:
        'Pass the dependency in instead of mocking its module, or use the real thing: an in-memory implementation or a temp directory.',
    },
    schema: [],
  },
  create(context) {
    const names = new Set(VITEST_UTILS);
    return {
      ImportDeclaration(node) {
        if (node.source.value !== 'vitest') return;
        for (const specifier of node.specifiers) {
          if (
            specifier.type === 'ImportSpecifier' &&
            VITEST_UTILS.has(specifier.imported.name)
          ) {
            names.add(specifier.local.name);
          }
        }
      },
      CallExpression(node) {
        const { callee } = node;
        if (
          callee.type === 'MemberExpression' &&
          !callee.computed &&
          callee.object.type === 'Identifier' &&
          names.has(callee.object.name) &&
          MODULE_MOCKS.has(callee.property.name)
        ) {
          context.report({ node, messageId: 'moduleMock' });
        }
      },
    };
  },
};

const FOAM_ISSUE_REF =
  /(?:^|[^\w&/])#[1-9]\d{3,4}\b|\b(?:issues?|PRs?|pull requests?)\s+#?[1-9]\d{2,4}\b|foambubble\/foam(?:#\d|\/(?:issues|pull)\/\d)/i;

const noIssueRefs = {
  meta: {
    type: 'suggestion',
    docs: { description: 'Disallow Foam issue references in comments.' },
    messages: {
      issueRef:
        "Say what the code must do, or what it can't change, instead of which Foam issue asked for it: git keeps that history. Tests may name the issue they cover.",
    },
    schema: [],
  },
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          if (FOAM_ISSUE_REF.test(comment.value)) {
            context.report({ node: comment, messageId: 'issueRef' });
          }
        }
      },
    };
  },
};

const DISABLE_DIRECTIVE =
  /^\s*(?:eslint|oxlint)-disable(?:-next-line|-line)?(?:\s|$)/;
const REASON = /\s--\s+\S/;

const requireDisableReason = {
  meta: {
    type: 'suggestion',
    docs: { description: 'Require a reason on every disable directive.' },
    messages: {
      reason:
        "Say why the rule doesn't apply here: `// eslint-disable-next-line <rule> -- <reason>`. If it does apply, fix the code instead.",
    },
    schema: [],
  },
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          if (
            DISABLE_DIRECTIVE.test(comment.value) &&
            !REASON.test(comment.value)
          ) {
            context.report({ node: comment, messageId: 'reason' });
          }
        }
      },
    };
  },
};

export default {
  meta: { name: 'foam' },
  rules: {
    'no-dynamic-import': noDynamicImport,
    'no-uri-file': noUriFile,
    'no-legacy-shim-files': noLegacyShimFiles,
    'no-module-mocks': noModuleMocks,
    'no-issue-refs': noIssueRefs,
    'require-disable-reason': requireDisableReason,
  },
};

import fs from 'node:fs';
import path from 'node:path';
import {
  FoamGraph,
  FoamTags,
  URI,
  resolveNote,
  renameNote,
  renameTag,
  renameSection,
  renameBlock,
} from '@foam/core';
import { withTmpWorkspace, TestLogger } from '../test/test-utils';
import { setColorsEnabled } from '../support/colors';

setColorsEnabled(false);
import { runRenameCommand } from './rename';

// ─── renameNote ───────────────────────────────────────────────────────────────

describe('renameNote', () => {
  it('renames the file and rewrites wikilinks pointing to it', () =>
    withTmpWorkspace(
      { 'alpha.md': '# Alpha', 'ref.md': '[[alpha]]' },
      async ({ rootDir, workspace, dataStore }) => {
        const graph = FoamGraph.fromWorkspace(workspace);
        const resource = resolveNote(workspace, { identifier: 'alpha' });
        const result = await renameNote(
          workspace,
          graph,
          dataStore,
          resource,
          'renamed'
        );

        expect(result.old_id).toBe('alpha');
        expect(result.id).toBe('renamed');
        expect(fs.existsSync(path.join(rootDir, 'renamed.md'))).toBe(true);
        expect(fs.existsSync(path.join(rootDir, 'alpha.md'))).toBe(false);
        expect(fs.readFileSync(path.join(rootDir, 'ref.md'), 'utf8')).toContain(
          '[[renamed]]'
        );
      }
    ));

  it('moves to a different directory when targetDir is given', () =>
    withTmpWorkspace(
      { 'alpha.md': '# Alpha', 'archive/.keep': '' },
      async ({ rootDir, workspace, dataStore }) => {
        const graph = FoamGraph.fromWorkspace(workspace);
        const resource = resolveNote(workspace, { identifier: 'alpha' });
        const targetDir = URI.file(path.join(rootDir, 'archive'));
        const result = await renameNote(
          workspace,
          graph,
          dataStore,
          resource,
          'alpha',
          targetDir
        );

        expect(fs.existsSync(path.join(rootDir, 'archive', 'alpha.md'))).toBe(
          true
        );
        expect(fs.existsSync(path.join(rootDir, 'alpha.md'))).toBe(false);
        expect(result.updated_links).toBe(0);
      }
    ));

  it('rewrites a link the note has to itself', () =>
    withTmpWorkspace(
      { 'alpha.md': '# Alpha\n\n[[alpha]]' },
      async ({ rootDir, workspace, dataStore }) => {
        const graph = FoamGraph.fromWorkspace(workspace);
        const resource = resolveNote(workspace, { identifier: 'alpha' });
        await renameNote(workspace, graph, dataStore, resource, 'renamed');

        expect(fs.readFileSync(path.join(rootDir, 'renamed.md'), 'utf8')).toBe(
          '# Alpha\n\n[[renamed]]'
        );
      }
    ));

  it('leaves the links to the note as they were when the move is refused', () =>
    withTmpWorkspace(
      { 'alpha.md': '# Alpha', 'ref.md': '[[alpha]]' },
      async ({ rootDir, workspace, dataStore }) => {
        const outside = path.join(
          rootDir,
          '..',
          `${path.basename(rootDir)}-escaped`
        );
        fs.mkdirSync(outside);
        try {
          fs.symlinkSync(outside, path.join(rootDir, 'linked'));
          const graph = FoamGraph.fromWorkspace(workspace);
          const resource = resolveNote(workspace, { identifier: 'alpha' });
          const targetDir = URI.file(path.join(rootDir, 'linked'));

          await expect(
            renameNote(
              workspace,
              graph,
              dataStore,
              resource,
              'renamed',
              targetDir
            )
          ).rejects.toThrow('outside the workspace');
          expect(fs.readFileSync(path.join(rootDir, 'ref.md'), 'utf8')).toBe(
            '[[alpha]]'
          );
          expect(fs.readdirSync(outside)).toEqual([]);
        } finally {
          fs.rmSync(outside, { recursive: true, force: true });
        }
      }
    ));

  it('errors when destination already exists', () =>
    withTmpWorkspace(
      { 'alpha.md': '# Alpha', 'beta.md': '# Beta' },
      async ({ workspace, dataStore }) => {
        const graph = FoamGraph.fromWorkspace(workspace);
        const resource = resolveNote(workspace, { identifier: 'alpha' });
        await expect(
          renameNote(workspace, graph, dataStore, resource, 'beta')
        ).rejects.toThrow('already exists');
      }
    ));

  it('errors when identifier is ambiguous', () =>
    withTmpWorkspace(
      { 'notes/alpha.md': '# Alpha', 'archive/alpha.md': '# Alpha (archived)' },
      async ({ workspace }) => {
        expect(() => resolveNote(workspace, { identifier: 'alpha' })).toThrow(
          'Ambiguous'
        );
      }
    ));
});

// ─── renameTag ────────────────────────────────────────────────────────────────

describe('renameTag', () => {
  it('renames a tag across all files', () =>
    withTmpWorkspace(
      { 'a.md': '# A\n\n#project', 'b.md': '# B\n\n#project' },
      async ({ rootDir, foam, dataStore }) => {
        const tags = FoamTags.fromWorkspace(foam.workspace);
        const result = await renameTag(
          tags,
          dataStore,
          'project',
          'work',
          false
        );

        expect(result.old_tag).toBe('project');
        expect(result.new_tag).toBe('work');
        expect(result.updated_notes).toBe(2);
        expect(fs.readFileSync(path.join(rootDir, 'a.md'), 'utf8')).toContain(
          '#work'
        );
        expect(fs.readFileSync(path.join(rootDir, 'b.md'), 'utf8')).toContain(
          '#work'
        );
      }
    ));

  it('renames child tags hierarchically', () =>
    withTmpWorkspace(
      {
        'a.md': '# A\n\n#project #project/frontend',
        'b.md': '# B\n\n#project/backend',
      },
      async ({ rootDir, foam, dataStore }) => {
        const tags = FoamTags.fromWorkspace(foam.workspace);
        await renameTag(tags, dataStore, 'project', 'work', false);

        expect(fs.readFileSync(path.join(rootDir, 'a.md'), 'utf8')).toContain(
          '#work/frontend'
        );
        expect(fs.readFileSync(path.join(rootDir, 'b.md'), 'utf8')).toContain(
          '#work/backend'
        );
      }
    ));

  it('errors when merging into existing tag without force', () =>
    withTmpWorkspace(
      { 'a.md': '# A\n\n#project', 'b.md': '# B\n\n#work' },
      async ({ rootDir, foam, dataStore }) => {
        const tags = FoamTags.fromWorkspace(foam.workspace);
        await expect(
          renameTag(tags, dataStore, 'project', 'work', false)
        ).rejects.toThrow(/will merge/);
      }
    ));

  it('merges tags when --force is given', () =>
    withTmpWorkspace(
      { 'a.md': '# A\n\n#project', 'b.md': '# B\n\n#work' },
      async ({ rootDir, foam, dataStore }) => {
        const tags = FoamTags.fromWorkspace(foam.workspace);
        const result = await renameTag(
          tags,
          dataStore,
          'project',
          'work',
          true
        );

        expect(result.old_tag).toBe('project');
        expect(result.new_tag).toBe('work');
        expect(fs.readFileSync(path.join(rootDir, 'a.md'), 'utf8')).toContain(
          '#work'
        );
        expect(fs.readFileSync(path.join(rootDir, 'b.md'), 'utf8')).toContain(
          '#work'
        );
      }
    ));
});

// ─── renameSection ────────────────────────────────────────────────────────────

describe('renameSection', () => {
  it('renames heading text and rewrites section links', () =>
    withTmpWorkspace(
      {
        'note.md': '# Note\n\n## Goals\n\nsome text\n',
        'ref.md': '[[note#Goals]]',
      },
      async ({ rootDir, workspace, dataStore }) => {
        const graph = FoamGraph.fromWorkspace(workspace);
        const resource = resolveNote(workspace, { identifier: 'note' });
        const result = await renameSection(
          workspace,
          graph,
          dataStore,
          resource,
          'Goals',
          'Objectives'
        );

        const noteContent = fs.readFileSync(
          path.join(rootDir, 'note.md'),
          'utf8'
        );
        expect(noteContent).toContain('## Objectives');
        expect(noteContent).not.toContain('## Goals');
        expect(result.updated_links).toBe(1);
      }
    ));

  it('renames a section whose label contains regex special characters', () =>
    withTmpWorkspace(
      {
        'note.md': '# Note\n\n## C++ Tips & Tricks (v2)\n\nsome text\n',
        'ref.md': '[[note#C++ Tips & Tricks (v2)]]',
      },
      async ({ rootDir, workspace, dataStore }) => {
        const graph = FoamGraph.fromWorkspace(workspace);
        const resource = resolveNote(workspace, { identifier: 'note' });
        const result = await renameSection(
          workspace,
          graph,
          dataStore,
          resource,
          'C++ Tips & Tricks (v2)',
          'C++ Tips & Tricks (v3)'
        );

        const noteContent = fs.readFileSync(
          path.join(rootDir, 'note.md'),
          'utf8'
        );
        expect(noteContent).toContain('## C++ Tips & Tricks (v3)');
        expect(noteContent).not.toContain('## C++ Tips & Tricks (v2)');
        expect(result.updated_links).toBe(1);
      }
    ));

  it('rewrites links written as text when the section is named by its slug', () =>
    withTmpWorkspace(
      {
        'note.md': '# Note\n\n## My Section\n\nsome text\n',
        'ref.md': '[[note#My Section]]',
      },
      async ({ rootDir, workspace, dataStore }) => {
        const graph = FoamGraph.fromWorkspace(workspace);
        const resource = resolveNote(workspace, { identifier: 'note' });
        const result = await renameSection(
          workspace,
          graph,
          dataStore,
          resource,
          'my-section',
          'Objectives'
        );

        expect(
          fs.readFileSync(path.join(rootDir, 'note.md'), 'utf8')
        ).toContain('## Objectives');
        expect(fs.readFileSync(path.join(rootDir, 'ref.md'), 'utf8')).toBe(
          '[[note#Objectives]]'
        );
        expect(result.updated_links).toBe(1);
      }
    ));

  it('replaces only the heading text, keeping its block anchor', () =>
    withTmpWorkspace(
      {
        'note.md': '# Note\n\n## **Goals** for now ^goals\n\nsome text\n',
        'ref.md': '[[note#Goals for now]]',
      },
      async ({ rootDir, workspace, dataStore }) => {
        const graph = FoamGraph.fromWorkspace(workspace);
        const resource = resolveNote(workspace, { identifier: 'note' });
        await renameSection(
          workspace,
          graph,
          dataStore,
          resource,
          'Goals for now',
          'Objectives'
        );

        expect(fs.readFileSync(path.join(rootDir, 'note.md'), 'utf8')).toBe(
          '# Note\n\n## Objectives ^goals\n\nsome text\n'
        );
        expect(fs.readFileSync(path.join(rootDir, 'ref.md'), 'utf8')).toBe(
          '[[note#Objectives]]'
        );
      }
    ));
});

// ─── renameBlock ──────────────────────────────────────────────────────────────

describe('renameBlock', () => {
  it('renames block anchor and rewrites block links', () =>
    withTmpWorkspace(
      {
        'note.md': '# Note\n\nsome text ^intro\n',
        'ref.md': '[[note#^intro]]',
      },
      async ({ rootDir, workspace, dataStore }) => {
        const graph = FoamGraph.fromWorkspace(workspace);
        const resource = resolveNote(workspace, { identifier: 'note' });
        const result = await renameBlock(
          workspace,
          graph,
          dataStore,
          resource,
          'intro',
          'overview'
        );

        const noteContent = fs.readFileSync(
          path.join(rootDir, 'note.md'),
          'utf8'
        );
        expect(noteContent).toContain('^overview');
        expect(noteContent).not.toContain('^intro');
        expect(result.updated_links).toBe(1);
      }
    ));
});

// ─── runRenameCommand ─────────────────────────────────────────────────────────

describe('runRenameCommand', () => {
  it('prints help with --help', async () => {
    const logger = new TestLogger();
    const code = await runRenameCommand(['--help'], logger);
    expect(code).toBe(0);
    expect(logger.logs[0]).toContain('foam rename');
  });

  it('errors for unknown subcommand', async () => {
    const logger = new TestLogger();
    const code = await runRenameCommand(['bogus'], logger);
    expect(code).toBe(1);
    expect(logger.errors[0]).toContain('Unknown subcommand');
  });

  it('note: renames a note and reports result as text', () =>
    withTmpWorkspace({ 'alpha.md': '# Alpha' }, async ({ rootDir }) => {
      const logger = new TestLogger();
      const code = await runRenameCommand(
        ['note', 'alpha', 'beta', '--workspace', rootDir],
        logger
      );
      expect(code).toBe(0);
      expect(logger.logs[0]).toContain('Renamed:');
      expect(logger.logs[0]).toContain('beta');
      expect(fs.existsSync(path.join(rootDir, 'beta.md'))).toBe(true);
    }));

  it('note: returns JSON output', () =>
    withTmpWorkspace({ 'alpha.md': '# Alpha' }, async ({ rootDir }) => {
      const logger = new TestLogger();
      const code = await runRenameCommand(
        ['note', 'alpha', 'beta', '--format', 'json', '--workspace', rootDir],
        logger
      );
      expect(code).toBe(0);
      const result = JSON.parse(logger.logs[0]);
      expect(result).toHaveProperty('old_id', 'alpha');
      expect(result).toHaveProperty('id', 'beta');
      expect(result).toHaveProperty('updated_links');
    }));

  it('tag: renames a tag and reports result as text', () =>
    withTmpWorkspace({ 'a.md': '# A\n\n#project' }, async ({ rootDir }) => {
      const logger = new TestLogger();
      const code = await runRenameCommand(
        ['tag', 'project', 'work', '--workspace', rootDir],
        logger
      );
      expect(code).toBe(0);
      expect(logger.logs[0]).toContain('#project');
      expect(logger.logs[0]).toContain('#work');
    }));

  it('tag: returns JSON output', () =>
    withTmpWorkspace({ 'a.md': '# A\n\n#project' }, async ({ rootDir }) => {
      const logger = new TestLogger();
      const code = await runRenameCommand(
        ['tag', 'project', 'work', '--format', 'json', '--workspace', rootDir],
        logger
      );
      expect(code).toBe(0);
      const result = JSON.parse(logger.logs[0]);
      expect(result).toHaveProperty('old_tag', 'project');
      expect(result).toHaveProperty('new_tag', 'work');
      expect(result).toHaveProperty('updated_notes');
    }));

  it('section: renames a section and reports result as text', () =>
    withTmpWorkspace(
      { 'note.md': '# Note\n\n## Goals\n' },
      async ({ rootDir }) => {
        const logger = new TestLogger();
        const code = await runRenameCommand(
          ['section', 'note', 'Goals', 'Objectives', '--workspace', rootDir],
          logger
        );
        expect(code).toBe(0);
        expect(logger.logs[0]).toContain('Goals');
        expect(logger.logs[0]).toContain('Objectives');
      }
    ));

  it('section: returns JSON output', () =>
    withTmpWorkspace(
      { 'note.md': '# Note\n\n## Goals\n' },
      async ({ rootDir }) => {
        const logger = new TestLogger();
        const code = await runRenameCommand(
          [
            'section',
            'note',
            'Goals',
            'Objectives',
            '--format',
            'json',
            '--workspace',
            rootDir,
          ],
          logger
        );
        expect(code).toBe(0);
        const result = JSON.parse(logger.logs[0]);
        expect(result).toHaveProperty('id', 'note');
        expect(result).toHaveProperty('updated_links');
      }
    ));

  it('block: renames a block anchor and reports result as text', () =>
    withTmpWorkspace(
      { 'note.md': '# Note\n\nsome text ^intro\n' },
      async ({ rootDir }) => {
        const logger = new TestLogger();
        const code = await runRenameCommand(
          ['block', 'note', 'intro', 'overview', '--workspace', rootDir],
          logger
        );
        expect(code).toBe(0);
        expect(logger.logs[0]).toContain('intro');
        expect(logger.logs[0]).toContain('overview');
      }
    ));

  it('block: returns JSON output', () =>
    withTmpWorkspace(
      { 'note.md': '# Note\n\nsome text ^intro\n' },
      async ({ rootDir }) => {
        const logger = new TestLogger();
        const code = await runRenameCommand(
          [
            'block',
            'note',
            'intro',
            'overview',
            '--format',
            'json',
            '--workspace',
            rootDir,
          ],
          logger
        );
        expect(code).toBe(0);
        const result = JSON.parse(logger.logs[0]);
        expect(result).toHaveProperty('id', 'note');
        expect(result).toHaveProperty('updated_links');
      }
    ));

  it('note: errors when note is not found', () =>
    withTmpWorkspace({ 'alpha.md': '# Alpha' }, async ({ rootDir }) => {
      const logger = new TestLogger();
      const code = await runRenameCommand(
        ['note', 'missing', 'beta', '--workspace', rootDir],
        logger
      );
      expect(code).toBe(1);
      expect(logger.errors[0]).toContain('missing');
    }));

  it('note: errors when new-name argument is missing', () =>
    withTmpWorkspace({ 'alpha.md': '# Alpha' }, async ({ rootDir }) => {
      const logger = new TestLogger();
      const code = await runRenameCommand(
        ['note', 'alpha', '--workspace', rootDir],
        logger
      );
      expect(code).toBe(1);
      expect(logger.errors[0]).toContain('Usage:');
    }));

  it('tag: errors when tag is not found', () =>
    withTmpWorkspace({ 'a.md': '# A\n\n#work' }, async ({ rootDir }) => {
      const logger = new TestLogger();
      const code = await runRenameCommand(
        ['tag', 'missing', 'other', '--workspace', rootDir],
        logger
      );
      expect(code).toBe(1);
      expect(logger.errors[0]).toBeTruthy();
    }));

  it('tag: errors when merging without --force', () =>
    withTmpWorkspace(
      { 'a.md': '# A\n\n#project', 'b.md': '# B\n\n#work' },
      async ({ rootDir }) => {
        const logger = new TestLogger();
        const code = await runRenameCommand(
          ['tag', 'project', 'work', '--workspace', rootDir],
          logger
        );
        expect(code).toBe(1);
        expect(logger.errors[0]).toContain('--force');
      }
    ));
});

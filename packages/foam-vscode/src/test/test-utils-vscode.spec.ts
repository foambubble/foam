import * as fs from 'fs';
import * as path from 'path';
import {
  cleanWorkspace,
  createFile,
  deleteFile,
  getFoamFromVSCode,
  getUriInWorkspace,
  waitForNoteInFoamWorkspace,
} from './test-utils-vscode';
import { randomString } from './test-utils';

describe('deleteFile', () => {
  it('resolves once the Foam workspace no longer lists the note', async () => {
    const note = await createFile('# Note');
    await waitForNoteInFoamWorkspace(note.uri);

    await deleteFile(note);

    const foam = await getFoamFromVSCode();
    expect(foam.workspace.find(note.uri)).toBeNull();
  });

  it('resolves once the Foam workspace no longer lists the notes in a deleted folder', async () => {
    const folder = `folder-${randomString()}`;
    const note = await createFile('# Note', [folder, 'note.md']);
    await waitForNoteInFoamWorkspace(note.uri);

    await deleteFile(getUriInWorkspace(folder));

    const foam = await getFoamFromVSCode();
    expect(foam.workspace.find(note.uri)).toBeNull();
  });
});

describe('cleanWorkspace', () => {
  it('drops from the Foam workspace a note in a folder VS Code does not watch', async () => {
    const name = `moved-in-${randomString()}`;
    const folder = getUriInWorkspace(name);
    // Outside the workspace folder, on the same file system so rename works
    const outside = path.join(folder.toFsPath(), '..', '..', `.${name}`);
    const note = folder.joinPath('nested', 'note.md');
    try {
      fs.mkdirSync(path.join(outside, 'nested'), { recursive: true });
      fs.writeFileSync(path.join(outside, 'nested', 'note.md'), '# Note');
      // On Linux VS Code then watches the moved folder but not `nested`, so it
      // reports nothing deleted in `nested`, as for folders made with
      // `mkdir -p`: https://github.com/parcel-bundler/watcher/issues/97
      fs.renameSync(outside, folder.toFsPath());
      await waitForNoteInFoamWorkspace(note);

      await cleanWorkspace();

      const foam = await getFoamFromVSCode();
      expect(foam.workspace.find(note)).toBeNull();
    } finally {
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
});

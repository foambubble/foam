import fs from 'node:fs';
import path from 'node:path';

const REPO = path.join(__dirname, '../../../..');
const FLAG = 'foam.experimental';

const { commands, menus, configuration } = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../../package.json'), 'utf8')
).contributes as {
  commands: { command: string; title: string }[];
  menus: { commandPalette: { command: string; when?: string }[] };
  configuration: { properties: Record<string, { description?: string }> };
};

const experimentalCommands = menus.commandPalette
  .filter(item => item.when?.includes(`config.${FLAG}`))
  .map(item => commands.find(c => c.command === item.command)!);

function markdownIn(folder: string): string[] {
  return fs
    .readdirSync(path.join(REPO, folder), { recursive: true })
    .map(file => path.join(folder, String(file)))
    .filter(file => file.endsWith('.md'));
}

const userFacingFiles = [
  'readme.md',
  ...markdownIn('docs/user'),
  ...markdownIn('.changeset'),
  ...fs
    .readdirSync(path.join(REPO, 'packages'))
    .flatMap(name =>
      ['README.md', 'CHANGELOG.md', 'WHATS_NEW.md'].map(file =>
        path.join('packages', name, file)
      )
    )
    .filter(file => fs.existsSync(path.join(REPO, file))),
];

const mentions = (term: string) =>
  userFacingFiles.filter(file =>
    fs
      .readFileSync(path.join(REPO, file), 'utf8')
      .toLowerCase()
      .includes(term.toLowerCase())
  );

describe('what foam.experimental turns on', () => {
  it('should not have its flag named in the docs, READMEs or changelogs', () => {
    expect(mentions(FLAG)).toEqual([]);
  });

  it.each(experimentalCommands.map(c => c.title.replace(/^Foam: /, '')))(
    'should not have "%s" in the docs, READMEs, changelogs or the flag\'s description',
    title => {
      expect(mentions(title)).toEqual([]);
      expect(
        configuration.properties[FLAG].description!.toLowerCase()
      ).not.toContain(title.toLowerCase());
    }
  );

  it('should not have settings that say they need it', () => {
    const settings = Object.entries(configuration.properties)
      .filter(([, property]) => JSON.stringify(property).includes(FLAG))
      .map(([key]) => key);

    expect(settings).toEqual([]);
  });
});

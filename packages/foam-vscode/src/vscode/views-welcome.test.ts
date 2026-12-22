import fs from 'node:fs';
import path from 'node:path';

interface ViewsWelcome {
  view: string;
  contents: string;
  when?: string;
}

const { views, viewsWelcome } = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../../package.json'), 'utf8')
).contributes as {
  views: Record<string, { id: string }[]>;
  viewsWelcome: ViewsWelcome[];
};

const welcomeOf = (view: string) => viewsWelcome.filter(w => w.view === view);

describe('view welcome messages', () => {
  it.each(Object.values(views).flatMap(group => group.map(v => v.id)))(
    '%s should say whether Foam is loading or stopped, and nothing else until it is ready',
    view => {
      const [loading, stopped, ...rest] = welcomeOf(view);

      expect(loading.when).toEqual('!foam.state');
      expect(stopped.when).toEqual("foam.state == 'stopped'");
      expect(rest.map(w => w.when)).toEqual(
        rest.map(() => expect.stringMatching(/^foam\.state == 'ready'/))
      );
    }
  );
});

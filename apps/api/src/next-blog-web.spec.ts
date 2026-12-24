export {};

type A = { title: string; keyword: string; priority: number; covered: boolean };
const lib = require('../../web/src/lib/next-blog') as {
  addIdeas: <T extends A>(articles: T[], ideas: T[]) => { articles: T[]; added: number };
};

const a = (title: string, priority = 2, covered = false): A => ({
  title,
  keyword: title.toLowerCase(),
  priority,
  covered,
});

describe('adding more ideas to a plan', () => {
  it('appends only ideas whose title is not in the plan yet', () => {
    const out = lib.addIdeas([a('One'), a('Two')], [a('two'), a('Three'), a('Three')]);
    expect(out.added).toBe(1);
    expect(out.articles.map((x) => x.title)).toEqual(['One', 'Two', 'Three']);
  });

  it('does not change the list it is given', () => {
    const base = [a('One')];
    lib.addIdeas(base, [a('Two')]);
    expect(base).toHaveLength(1);
  });
});

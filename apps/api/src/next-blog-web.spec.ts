export {};

type A = { title: string; keyword: string; priority: number; covered: boolean };
const lib = require('../../web/src/lib/next-blog') as {
  nextBlog: <T extends A>(articles: T[], written: (a: T) => unknown) => T | null;
  addIdeas: <T extends A>(articles: T[], ideas: T[]) => { articles: T[]; added: number };
};

const a = (title: string, priority = 2, covered = false): A => ({
  title,
  keyword: title.toLowerCase(),
  priority,
  covered,
});

describe('the next blog to write', () => {
  it('is the most important idea not written yet and not already covered', () => {
    const list = [a('Done', 1), a('Covered', 1, true), a('Later', 3), a('Next', 1), a('Mid', 2)];
    expect(lib.nextBlog(list, (x) => (x.title === 'Done' ? { id: 1 } : undefined))?.title).toBe(
      'Next',
    );
  });

  it('keeps the plan order among equal priorities, and is null when nothing is left', () => {
    expect(lib.nextBlog([a('One'), a('Two')], () => undefined)?.title).toBe('One');
    expect(lib.nextBlog([a('Only', 1, true)], () => undefined)).toBeNull();
    expect(lib.nextBlog([], () => undefined)).toBeNull();
  });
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

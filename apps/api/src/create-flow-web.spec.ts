export {};

// eslint-disable-next-line @typescript-eslint/no-var-requires
const lib = require('../../web/src/lib/create-flow') as {
  whatIsMissing: (state: {
    mode: 'write' | 'file' | 'saved';
    text: string;
    hasFile: boolean;
    sourceId: string;
    confirmed: number | null;
    kinds: number;
  }) => string | null;
  isLink: (text: string) => boolean;
  pickSource: (current: string, fromAddress: string, ids: string[]) => string;
  draftOptions: (
    kind: string,
    s: {
      language: string;
      style: string;
      tone: string;
      length: string;
      audience: string;
      keyword: string;
      instructions: string;
    },
    brief?: null,
    natural?: boolean,
  ) => Record<string, string>;
  pieceBadge: (p: { status: string; approvalStatus: string }) => 'approval' | 'status';
};

const base = {
  mode: 'write' as const,
  text: 'We open a new shop in Casablanca.',
  hasFile: false,
  sourceId: '',
  confirmed: null,
  kinds: 1,
};

describe('why the create button is not ready', () => {
  it('is ready with enough text and one place to publish', () => {
    expect(lib.whatIsMissing(base)).toBeNull();
  });

  it('names the first thing missing', () => {
    expect(lib.whatIsMissing({ ...base, text: 'short' })).toBe('text');
    expect(lib.whatIsMissing({ ...base, text: 'Opening on [date] at our new shop' })).toBe(
      'blanks',
    );
    expect(lib.whatIsMissing({ ...base, kinds: 0 })).toBe('kind');
    expect(lib.whatIsMissing({ ...base, mode: 'file' })).toBe('file');
    expect(lib.whatIsMissing({ ...base, mode: 'saved' })).toBe('source');
    expect(lib.whatIsMissing({ ...base, mode: 'saved', sourceId: 's1', confirmed: 0 })).toBe(
      'facts',
    );
  });

  it('accepts a web address, a chosen file or a saved document', () => {
    expect(lib.whatIsMissing({ ...base, text: 'https://a.ma' })).toBeNull();
    expect(lib.whatIsMissing({ ...base, mode: 'file', hasFile: true })).toBeNull();
    expect(lib.whatIsMissing({ ...base, mode: 'saved', sourceId: 's1', confirmed: 3 })).toBeNull();
  });

  it('only treats a lone address as a link', () => {
    expect(lib.isLink(' https://shop.example/offer ')).toBe(true);
    expect(lib.isLink('See https://shop.example today')).toBe(false);
  });
});

describe('options sent to the AI', () => {
  const settings = {
    language: '',
    style: 'informative',
    tone: 'friendly',
    length: 'short',
    audience: '  parents ',
    keyword: 'french courses',
    instructions: '   ',
  };

  it('leaves out empty choices and keeps the keyword for articles only', () => {
    expect(lib.draftOptions('ARTICLE', settings)).toEqual({
      style: 'informative',
      tone: 'friendly',
      length: 'short',
      audience: 'parents',
      primaryKeyword: 'french courses',
    });
    expect(lib.draftOptions('ARTICLE', settings, null, true).voice).toBe('natural');
    expect(lib.draftOptions('INSTAGRAM', settings, null, true).voice).toBeUndefined();
    expect(lib.draftOptions('INSTAGRAM', { ...settings, language: 'fr' })).toEqual({
      style: 'informative',
      tone: 'friendly',
      length: 'short',
      language: 'fr',
      audience: 'parents',
    });
  });
});

describe('one label per piece in the list', () => {
  it('shows the approval step once there is one, else the draft state', () => {
    expect(lib.pieceBadge({ status: 'DRAFT', approvalStatus: 'DRAFT' })).toBe('status');
    expect(lib.pieceBadge({ status: 'NEEDS_REVIEW', approvalStatus: 'DRAFT' })).toBe('status');
    expect(lib.pieceBadge({ status: 'DRAFT', approvalStatus: 'APPROVED' })).toBe('approval');
  });
});

describe('which saved document is selected', () => {
  it('keeps a just-saved document even before the list has it, so a retry uses the right one', () => {
    expect(lib.pickSource('new', '', ['old'])).toBe('new');
  });

  it('starts with the first one, also when the address names a document that is gone', () => {
    expect(lib.pickSource('', '', ['a', 'b'])).toBe('a');
    expect(lib.pickSource('gone', 'gone', ['a'])).toBe('a');
    expect(lib.pickSource('b', 'b', ['a', 'b'])).toBe('b');
    expect(lib.pickSource('', '', [])).toBe('');
  });
});

describe('opening the create page from the SEO plan', () => {
  const { linkLanguage, topicInstructions } = require('../../web/src/lib/create-flow') as {
    linkLanguage: (v: string | null) => string;
    topicInstructions: (topic: string, instructions: string, fromDocument: boolean) => string;
  };

  it('keeps only a known language', () => {
    expect(linkLanguage('fr')).toBe('fr');
    expect(linkLanguage('ar')).toBe('ar');
    expect(linkLanguage('de')).toBe('');
    expect(linkLanguage(null)).toBe('');
  });

  it('tells the AI the article topic when it writes from a saved document', () => {
    const out = topicInstructions('Les 5 étapes de l’inspection', 'Réponse courte', true);
    expect(out).toContain('étapes de l’inspection');
    expect(out).toContain('Réponse courte');
    // figures typed as instructions count as confirmed, and the plan title was written by the AI
    expect(out).not.toMatch(/\d/);
  });

  it('removes figures without leaving broken words behind', () => {
    const a = topicInstructions('Marrakech Travel Guide: 2 to 4 Days in the Red City', '', true);
    expect(a).toContain('Marrakech Travel Guide');
    expect(a).toContain('Red City');
    expect(a).not.toMatch(/\bto\s+days\b/i);
    expect(a).not.toMatch(/\d/);
    const b = topicInstructions(
      '21 Things to Do in Morocco: From Camel Treks to Hammams',
      '',
      true,
    );
    expect(b).toContain('Things to Do in Morocco');
    expect(topicInstructions('Chefchaouen in 1-2 Days', '', true)).not.toMatch(/\bin\s*$|-/);
  });

  it('keeps the instructions alone when the topic is in the typed text', () => {
    expect(topicInstructions('Titre', 'Réponse courte', false)).toBe('Réponse courte');
  });

  it('stays within 500 characters', () => {
    expect(topicInstructions('T', 'x'.repeat(600), true).length).toBeLessThanOrEqual(500);
  });
});

export {};

// eslint-disable-next-line @typescript-eslint/no-var-requires
const lib = require('../../web/src/lib/dictation') as {
  canDictate: (field: {
    tag: string;
    type?: string;
    readOnly?: boolean;
    disabled?: boolean;
  }) => boolean;
  insertSpoken: (
    value: string,
    start: number | null,
    end: number | null,
    spoken: string,
    maxLength?: number,
  ) => { value: string; caret: number };
  SPEECH_LANGS: readonly { id: string; tag: string }[];
  speechProblem: (code: string) => string | null;
};

describe('which fields take voice typing', () => {
  it('takes writing fields', () => {
    expect(lib.canDictate({ tag: 'TEXTAREA' })).toBe(true);
    expect(lib.canDictate({ tag: 'INPUT', type: 'text' })).toBe(true);
    expect(lib.canDictate({ tag: 'INPUT', type: 'search' })).toBe(true);
    expect(lib.canDictate({ tag: 'INPUT' })).toBe(true);
  });

  it('never takes secrets, addresses or locked fields', () => {
    for (const type of [
      'password',
      'email',
      'url',
      'number',
      'date',
      'file',
      'checkbox',
      'color',
    ]) {
      expect(lib.canDictate({ tag: 'INPUT', type })).toBe(false);
    }
    expect(lib.canDictate({ tag: 'TEXTAREA', readOnly: true })).toBe(false);
    expect(lib.canDictate({ tag: 'TEXTAREA', disabled: true })).toBe(false);
    expect(lib.canDictate({ tag: 'SELECT' })).toBe(false);
  });
});

describe('putting spoken words into a field', () => {
  it('adds a space between what was written and what was said', () => {
    expect(lib.insertSpoken('Our shop', 8, 8, ' opens Friday ')).toEqual({
      value: 'Our shop opens Friday',
      caret: 21,
    });
  });

  it('writes where the cursor is and replaces a selection', () => {
    expect(lib.insertSpoken('Hello world', 5, 5, 'big').value).toBe('Hello big world');
    expect(lib.insertSpoken('Price 10 dh', 6, 8, '200').value).toBe('Price 200 dh');
  });

  it('adds to the end when the cursor is unknown', () => {
    expect(lib.insertSpoken('', null, null, 'Bonjour').value).toBe('Bonjour');
    expect(lib.insertSpoken('A', null, null, 'B').value).toBe('A B');
  });

  it('respects the field limit and ignores silence', () => {
    expect(lib.insertSpoken('1234', 4, 4, '5678', 6).value).toBe('1234 5');
    expect(lib.insertSpoken('same', 4, 4, '   ')).toEqual({ value: 'same', caret: 4 });
  });
});

describe('speech settings', () => {
  it('offers English, French and Arabic', () => {
    expect(lib.SPEECH_LANGS.map((l) => l.id)).toEqual(['en', 'fr', 'ar']);
    expect(lib.SPEECH_LANGS.every((l) => /^[a-z]{2}-[A-Z]{2}$/.test(l.tag))).toBe(true);
  });

  it('turns browser errors into something to tell the person', () => {
    expect(lib.speechProblem('not-allowed')).toBe('blocked');
    expect(lib.speechProblem('service-not-allowed')).toBe('blocked');
    expect(lib.speechProblem('audio-capture')).toBe('noMic');
    expect(lib.speechProblem('no-speech')).toBe('silent');
    expect(lib.speechProblem('network')).toBe('network');
    expect(lib.speechProblem('something-new')).toBe('failed');
    // stopping on purpose is not a problem
    expect(lib.speechProblem('aborted')).toBeNull();
  });
});

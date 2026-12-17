/* eslint-disable @typescript-eslint/no-require-imports -- pure web helper, tested here */
const { LOCALE_BOOT_SCRIPT } = require('../../web/src/lib/i18n/boot-script') as {
  LOCALE_BOOT_SCRIPT: string;
};

/** Runs the page-start script against a stand-in page and returns what is left in its <head>. */
function headAfterStart(children: { nodeType: number; textContent: string }[]) {
  const kids = children.map((c) => ({
    ...c,
    remove() {
      kids.splice(kids.indexOf(this), 1);
    },
  }));
  const document = { head: { childNodes: kids }, documentElement: {} };
  new Function('document', 'localStorage', 'navigator', LOCALE_BOOT_SCRIPT)(
    document,
    { getItem: () => 'fr' },
    {},
  );
  return { left: kids.map((k) => k.textContent), lang: (document.documentElement as any).lang };
}

describe('the script that runs before the page appears', () => {
  // The host adds a note with line breaks to <head>; React then fails to take over the page.
  it('drops the empty line breaks a host adds, and keeps everything else', () => {
    const { left, lang } = headAfterStart([
      { nodeType: 3, textContent: '\n' },
      { nodeType: 8, textContent: ' hosted on… ' },
      { nodeType: 3, textContent: '\n     ' },
      { nodeType: 1, textContent: 'body{}' },
      { nodeType: 3, textContent: 'words' },
    ]);
    expect(left).toEqual([' hosted on… ', 'body{}', 'words']);
    expect(lang).toBe('fr');
  });
});

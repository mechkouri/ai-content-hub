import { auditPage } from './site-audit';
import { blockedBots } from './robots';

const failed = (head: string, body: string) =>
  auditPage(`<html><head>${head}</head><body>${body}</body></html>`, 'https://a.example/')
    .checks.filter((c) => !c.ok)
    .map((c) => c.id);

describe('whether search engines and AI assistants may read a site', () => {
  it('names the readers shut out of the whole site', () => {
    const txt =
      'User-agent: GPTBot\nUser-agent: OAI-SearchBot\nDisallow: /\n\nUser-agent: *\nDisallow: /admin/';
    expect(blockedBots(txt)).toEqual(['ChatGPT']);
    expect(blockedBots('User-agent: *\nDisallow: /')).toEqual([
      'Google',
      'Bing',
      'ChatGPT',
      'Perplexity',
      'Claude',
    ]);
  });

  it('lets a reader named apart override the rule for everyone', () => {
    const txt = 'User-agent: *\nDisallow: / # closed\n\nUser-agent: Googlebot\nAllow: /';
    expect(blockedBots(txt)).not.toContain('Google');
  });

  it('is calm about no file, an HTML page or an empty rule', () => {
    for (const txt of ['', '<html>not found</html>', 'User-agent: *\nDisallow:']) {
      expect(blockedBots(txt)).toEqual([]);
    }
  });
});

describe('what helps a page be quoted', () => {
  it('flags a page that forbids quoting, asks no question and shows no date', () => {
    const got = failed('<meta name="robots" content="index, nosnippet">', '<h2>Services</h2>');
    expect(got).toEqual(expect.arrayContaining(['snippet', 'questions', 'dated']));
  });

  it('accepts question subheadings in three languages and a date', () => {
    for (const heading of ['Comment faire ?', 'Why it matters', 'كيف تنظف المطبخ']) {
      const got = failed(
        '<meta property="article:modified_time" content="2026-12-01">',
        `<h2>${heading}</h2>`,
      );
      expect(got).not.toContain('questions');
      expect(got).not.toContain('dated');
      expect(got).not.toContain('snippet');
    }
  });
});
